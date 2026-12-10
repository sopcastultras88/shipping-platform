import type { NextFunction, Request, Response, Router } from "express";
import { documentState, findConflict, validateRotation } from "./logic";

export const manifest = { id: "crew", name: "Crewing", version: "1.0.0", coreApi: "^1", schema: "mod_crew" };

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

  router.get("/seafarers", wrap(async (_req, res, c, user) => {
    if (!allow(res, user, "crew.read")) return;
    const rows = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "select id, full_name, rank, nationality, status from mod_crew.seafarer order by full_name"
    )).rows);
    res.json({ items: rows });
  }));

  router.get("/seafarers/:id", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "crew.read")) return;
    const data = await c.withTenant(user.tenantId, async (cl) => {
      const person = (await cl.query("select id, full_name, rank, nationality, birth_year, status from mod_crew.seafarer where id = $1", [req.params.id])).rows[0];
      if (!person) return null;
      const docs = (await cl.query("select id, kind, number, issued_on, expires_on, issuer from mod_crew.document where seafarer_id = $1 order by expires_on", [req.params.id])).rows;
      return { person, documents: docs };
    });
    if (!data) return fail(res, 404, "seafarer not found");
    // Чтение персональных данных фиксируется в аудите.
    await c.audit.append({ tenantId: user.tenantId, actorEmail: user.email, action: "crew.seafarerViewed", entityType: "seafarer", entityId: req.params.id });
    res.json({
      ...data,
      documents: data.documents.map((d: any) => ({ ...d, state: documentState(d.expires_on) }))
    });
  }));

  router.post("/seafarers", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "crew.write")) return;
    const b = req.body ?? {};
    if (!b.fullName || !b.rank) return fail(res, 400, "fullName and rank are required");
    const row = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "insert into mod_crew.seafarer (tenant_id, full_name, rank, nationality, birth_year) values ($1,$2,$3,$4,$5) returning id",
      [user.tenantId, b.fullName, b.rank, b.nationality ?? null, b.birthYear ?? null]
    )).rows[0]);
    res.status(201).json(row);
  }));

  router.post("/seafarers/:id/documents", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "crew.write")) return;
    const b = req.body ?? {};
    if (!b.kind || !b.number || !b.expiresOn) return fail(res, 400, "kind, number and expiresOn are required");
    const row = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "insert into mod_crew.document (tenant_id, seafarer_id, kind, number, issued_on, expires_on, issuer) values ($1,$2,$3,$4,$5,$6,$7) returning id",
      [user.tenantId, req.params.id, b.kind, b.number, b.issuedOn ?? null, b.expiresOn, b.issuer ?? null]
    )).rows[0]);
    res.status(201).json(row);
  }));

  router.get("/expiring", wrap(async (_req, res, c, user) => {
    if (!allow(res, user, "crew.read")) return;
    const rows = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "select d.id, d.kind, d.number, d.expires_on, s.full_name, s.rank from mod_crew.document d join mod_crew.seafarer s on s.id = d.seafarer_id order by d.expires_on"
    )).rows);
    const items = rows.map((r: any) => ({ ...r, state: documentState(r.expires_on) })).filter((r: any) => r.state !== "ok");
    res.json({ items });
  }));

  router.get("/rotations", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "crew.read")) return;
    const rows = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "select r.id, r.position, r.sign_on, r.sign_off, r.status, s.full_name, v.name as vessel from mod_crew.rotation r join mod_crew.seafarer s on s.id = r.seafarer_id join core.vessel v on v.id = r.vessel_id where ($1::uuid is null or r.vessel_id = $1) order by r.sign_on desc limit 200",
      [req.query.vesselId ?? null]
    )).rows);
    res.json({ items: rows });
  }));

  router.post("/rotations", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "crew.write")) return;
    const b = req.body ?? {};
    const errors = validateRotation(b);
    if (!b.seafarerId || !b.vesselId) errors.push("seafarerId and vesselId are required");
    if (errors.length) return fail(res, 400, errors.join("; "));
    const existing = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "select sign_on, sign_off, status from mod_crew.rotation where seafarer_id = $1", [b.seafarerId]
    )).rows);
    const conflict = findConflict(existing as any, { sign_on: b.signOn, sign_off: b.signOff, status: "planned" });
    if (conflict) return fail(res, 409, "seafarer has an overlapping rotation");
    const row = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "insert into mod_crew.rotation (tenant_id, seafarer_id, vessel_id, position, sign_on, sign_off) values ($1,$2,$3,$4,$5,$6) returning id, status",
      [user.tenantId, b.seafarerId, b.vesselId, b.position ?? null, b.signOn, b.signOff]
    )).rows[0]);
    await c.audit.append({ tenantId: user.tenantId, actorEmail: user.email, action: "rotation.planned", entityType: "rotation", entityId: row.id, payload: { signOn: b.signOn, signOff: b.signOff } });
    res.status(201).json(row);
  }));

  router.post("/rotations/:id/status", wrap(async (req, res, c, user) => {
    const target = String(req.body?.status ?? "");
    const need = target === "active" ? "crew.approve" : "crew.write";
    if (!allow(res, user, need)) return;
    const cur = await c.withTenant(user.tenantId, async (cl) => (await cl.query("select status from mod_crew.rotation where id = $1", [req.params.id])).rows[0]);
    if (!cur) return fail(res, 404, "rotation not found");
    const allowed: Record<string, string[]> = { planned: ["active", "cancelled"], active: ["completed", "cancelled"], completed: [], cancelled: [] };
    if (!(allowed[cur.status] ?? []).includes(target)) return fail(res, 409, "transition " + cur.status + " -> " + target + " is not allowed");
    await c.withTenant(user.tenantId, async (cl) => cl.query("update mod_crew.rotation set status = $1 where id = $2", [target, req.params.id]));
    res.json({ ok: true, status: target });
  }));
}
