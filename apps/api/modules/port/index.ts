import type { NextFunction, Request, Response, Router } from "express";
import { findBerthConflict, productivity, stayHours, validateCall } from "./logic";

export const manifest = { id: "port", name: "Port & Terminal", version: "1.0.0", coreApi: "^1", schema: "mod_port" };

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

  router.get("/berths", wrap(async (_req, res, c, user) => {
    if (!allow(res, user, "port.read")) return;
    const rows = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "select b.id, b.code, b.name, b.length_m, b.max_draft_m, b.specialization, b.status, p.name as port from mod_port.berth b join core.port p on p.id = b.port_id order by b.code"
    )).rows);
    res.json({ items: rows });
  }));

  router.post("/berths", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "port.approve")) return;
    const b = req.body ?? {};
    if (!b.portId || !b.code || !b.name || !b.lengthM || !b.maxDraftM || !b.specialization) return fail(res, 400, "portId, code, name, lengthM, maxDraftM and specialization are required");
    const row = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "insert into mod_port.berth (tenant_id, port_id, code, name, length_m, max_draft_m, specialization) values ($1,$2,$3,$4,$5,$6,$7) returning id, code",
      [user.tenantId, b.portId, b.code, b.name, b.lengthM, b.maxDraftM, b.specialization]
    )).rows[0]);
    res.status(201).json(row);
  }));

  router.get("/calls", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "port.read")) return;
    const rows = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "select vc.id, vc.arrived_at, vc.departed_at, vc.status, b.code as berth, v.name as vessel from mod_port.vessel_call vc join mod_port.berth b on b.id = vc.berth_id join core.vessel v on v.id = vc.vessel_id where ($1::uuid is null or vc.berth_id = $1) order by vc.arrived_at desc limit 200",
      [req.query.berthId ?? null]
    )).rows);
    res.json({ items: rows.map((r: any) => ({ ...r, stayHours: stayHours(r as any) })) });
  }));

  router.post("/calls", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "port.write")) return;
    const b = req.body ?? {};
    const errors = validateCall(b);
    if (!b.berthId || !b.vesselId) errors.push("berthId and vesselId are required");
    if (errors.length) return fail(res, 400, errors.join("; "));
    const existing = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "select arrived_at, departed_at, status from mod_port.vessel_call where berth_id = $1", [b.berthId]
    )).rows);
    const conflict = findBerthConflict(existing as any, { arrived_at: b.arrivedAt, departed_at: b.departedAt ?? null, status: "planned" });
    if (conflict) return fail(res, 409, "berth is occupied for the requested period");
    const row = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "insert into mod_port.vessel_call (tenant_id, berth_id, vessel_id, voyage_id, arrived_at, departed_at, status) values ($1,$2,$3,$4,$5,$6,$7) returning id, status",
      [user.tenantId, b.berthId, b.vesselId, b.voyageId ?? null, b.arrivedAt, b.departedAt ?? null, b.departedAt ? "departed" : "berthed"]
    )).rows[0]);
    await c.audit.append({ tenantId: user.tenantId, actorEmail: user.email, action: "berth.assigned", entityType: "vessel_call", entityId: row.id, payload: { berthId: b.berthId } });
    res.status(201).json(row);
  }));

  router.post("/calls/:id/depart", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "port.write")) return;
    const at = String(req.body?.departedAt ?? new Date().toISOString());
    const changed = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "update mod_port.vessel_call set departed_at = $1, status = 'departed' where id = $2 and status in ('planned','berthed') returning id",
      [at, req.params.id]
    )).rowCount);
    if (!changed) return fail(res, 409, "call is not active");
    res.json({ ok: true, departedAt: at });
  }));

  router.get("/operations", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "port.read")) return;
    const rows = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "select id, vessel_call_id, direction, cargo, quantity, unit_code, started_at, ended_at from mod_port.cargo_operation where ($1::uuid is null or vessel_call_id = $1) order by started_at desc limit 200",
      [req.query.callId ?? null]
    )).rows);
    res.json({ items: rows.map((r: any) => ({ ...r, ratePerHour: productivity(Number(r.quantity), r.started_at, r.ended_at) })) });
  }));

  router.post("/operations", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "port.write")) return;
    const b = req.body ?? {};
    if (!b.callId || !b.direction || !b.cargo || !b.quantity || !b.unitCode || !b.startedAt) return fail(res, 400, "callId, direction, cargo, quantity, unitCode and startedAt are required");
    if (b.direction !== "load" && b.direction !== "discharge") return fail(res, 400, "direction must be load or discharge");
    const row = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "insert into mod_port.cargo_operation (tenant_id, vessel_call_id, direction, cargo, quantity, unit_code, started_at, ended_at) values ($1,$2,$3,$4,$5,$6,$7,$8) returning id",
      [user.tenantId, b.callId, b.direction, b.cargo, b.quantity, b.unitCode, b.startedAt, b.endedAt ?? null]
    )).rows[0]);
    await c.audit.append({ tenantId: user.tenantId, actorEmail: user.email, action: "cargo.completed", entityType: "cargo_operation", entityId: row.id, payload: { direction: b.direction, quantity: b.quantity } });
    res.status(201).json(row);
  }));

  router.get("/summary", wrap(async (_req, res, c, user) => {
    if (!allow(res, user, "port.read")) return;
    const data = await c.withTenant(user.tenantId, async (cl) => {
      const berths = (await cl.query("select count(*)::int as total from mod_port.berth where status = 'active'")).rows[0];
      const calls = (await cl.query("select arrived_at, departed_at, status from mod_port.vessel_call")).rows;
      const ops = (await cl.query("select quantity, unit_code, started_at, ended_at from mod_port.cargo_operation")).rows;
      return { berths, calls, ops };
    });
    const stays = data.calls.map((c: any) => stayHours(c as any)).filter((h: number | null) => h !== null) as number[];
    const avgStay = stays.length ? Math.round((stays.reduce((a, b) => a + b, 0) / stays.length) * 100) / 100 : 0;
    const throughput = data.ops.reduce((acc: number, o: any) => acc + Number(o.quantity), 0);
    res.json({ berths: data.berths.total, calls: data.calls.length, activeCalls: data.calls.filter((c: any) => c.status === "berthed").length, avgStayHours: avgStay, throughput: Math.round(throughput * 1000) / 1000 });
  }));
}
