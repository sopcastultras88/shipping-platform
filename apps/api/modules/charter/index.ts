import type { NextFunction, Request, Response, Router } from "express";
import { calculateStatement, canApprove, validateStatement, type ExceptionWindow } from "./logic";

export const manifest = { id: "charter", name: "Chartering", version: "1.0.0", coreApi: "^1", schema: "mod_charter" };

export interface ModuleContext {
  withTenant: (tenantId: string, fn: (client: any) => Promise<any>) => Promise<any>;
  audit: { append: (input: any) => Promise<{ id: string; hash: string }> };
  resolveUser: (tenantCode: string, email: string) => Promise<any>;
}

type Handler = (req: Request, res: Response, ctx: ModuleContext, user: any) => Promise<void>;
const fail = (res: Response, code: number, msg: string) => { res.status(code).json({ error: msg }); };
const allow = (res: Response, user: any, perm: string) => {
  if (!user?.permissions?.includes(perm)) { fail(res, 403, perm + " required"); return false; }
  return true;
};

export function register(router: Router, ctx: ModuleContext): void {
  const wrap = (h: Handler) => async (req: Request, res: Response, next: NextFunction) => {
    try {
      const code = String(req.headers["x-tenant-code"] ?? "demo");
      const email = String(req.headers["x-user-email"] ?? "");
      await h(req, res, ctx, await ctx.resolveUser(code, email));
    } catch (e) { next(e); }
  };

  router.get("/charter-parties", wrap(async (_req, res, c, user) => {
    if (!allow(res, user, "charter.read")) return;
    const rows = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "select cp.id, cp.fixture_no, cp.kind, cp.rate, cp.currency, cp.status, cp.laytime_hours, v.name as vessel, c.name as counterparty from mod_charter.charter_party cp join core.vessel v on v.id = cp.vessel_id join core.counterparty c on c.id = cp.counterparty_id order by cp.created_at desc limit 200"
    )).rows);
    res.json({ items: rows });
  }));

  router.post("/charter-parties", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "charter.write")) return;
    const b = req.body ?? {};
    const required = ["vesselId", "counterpartyId", "fixtureNo", "kind", "rate", "currency", "laytimeHours"];
    const missing = required.filter((k) => b[k] === undefined || b[k] === null || b[k] === "");
    if (missing.length) return fail(res, 400, "missing: " + missing.join(", "));
    if (b.kind !== "voyage" && b.kind !== "time") return fail(res, 400, "kind must be voyage or time");
    const row = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "insert into mod_charter.charter_party (tenant_id, vessel_id, counterparty_id, voyage_id, fixture_no, kind, rate, currency, laytime_hours, demurrage_per_day, despatch_per_day) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning id, fixture_no, status",
      [user.tenantId, b.vesselId, b.counterpartyId, b.voyageId ?? null, b.fixtureNo, b.kind, b.rate, b.currency, b.laytimeHours, b.demurragePerDay ?? 0, b.despatchPerDay ?? 0]
    )).rows[0]);
    await c.audit.append({ tenantId: user.tenantId, actorEmail: user.email, action: "fixture.created", entityType: "charter_party", entityId: row.id, payload: { fixtureNo: b.fixtureNo } });
    res.status(201).json(row);
  }));

  router.get("/charter-parties/:id", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "charter.read")) return;
    const data = await c.withTenant(user.tenantId, async (cl) => {
      const party = (await cl.query("select * from mod_charter.charter_party where id = $1", [req.params.id])).rows[0];
      if (!party) return null;
      const statements = (await cl.query("select * from mod_charter.statement where charter_party_id = $1 order by created_at desc", [req.params.id])).rows;
      return { party, statements };
    });
    if (!data) return fail(res, 404, "charter party not found");
    res.json(data);
  }));

  router.post("/charter-parties/:id/statements", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "charter.write")) return;
    const b = req.body ?? {};
    const errors = validateStatement(b);
    if (errors.length) return fail(res, 400, errors.join("; "));
    const party = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "select laytime_hours, demurrage_per_day, despatch_per_day from mod_charter.charter_party where id = $1", [req.params.id]
    )).rows[0]);
    if (!party) return fail(res, 404, "charter party not found");
    const result = calculateStatement(
      { commencedAt: b.commencedAt, completedAt: b.completedAt, exceptions: (b.exceptions ?? []) as ExceptionWindow[] },
      { laytimeHours: Number(party.laytime_hours), demurragePerDay: Number(party.demurrage_per_day), despatchPerDay: Number(party.despatch_per_day) }
    );
    const row = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "insert into mod_charter.statement (tenant_id, charter_party_id, commenced_at, completed_at, exceptions, used_hours, demurrage_hours, amount, direction, created_by) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning id, used_hours, demurrage_hours, amount, direction, status",
      [user.tenantId, req.params.id, b.commencedAt, b.completedAt, JSON.stringify(b.exceptions ?? []), result.usedHours, result.demurrageHours, result.amount, result.direction, user.email]
    )).rows[0]);
    await c.audit.append({ tenantId: user.tenantId, actorEmail: user.email, action: "statement.calculated", entityType: "statement", entityId: row.id, payload: { direction: result.direction, amount: result.amount } });
    res.status(201).json(row);
  }));

  router.post("/statements/:id/approve", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "charter.approve")) return;
    const st = await c.withTenant(user.tenantId, async (cl) => (await cl.query("select status, created_by from mod_charter.statement where id = $1", [req.params.id])).rows[0]);
    if (!st) return fail(res, 404, "statement not found");
    const blocker = canApprove(st.status, user.email, st.created_by);
    if (blocker) return fail(res, 409, blocker);
    await c.withTenant(user.tenantId, async (cl) => cl.query("update mod_charter.statement set status = 'approved', approved_by = $1 where id = $2", [user.email, req.params.id]));
    await c.audit.append({ tenantId: user.tenantId, actorEmail: user.email, action: "statement.approved", entityType: "statement", entityId: req.params.id });
    res.json({ ok: true, status: "approved" });
  }));
}
