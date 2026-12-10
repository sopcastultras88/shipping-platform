import type { NextFunction, Request, Response, Router } from "express";
import { canTransition, validateNoonReport, voyageProgress, type NoonReportInput } from "./logic";

export const manifest = {
  id: "voyage-ops",
  name: "Voyage Operations",
  version: "1.0.0",
  coreApi: "^1",
  schema: "mod_voyage"
};

export interface ModuleContext {
  withTenant: (tenantId: string, fn: (client: any) => Promise<any>) => Promise<any>;
  query: (sql: string, params?: unknown[]) => Promise<any>;
  audit: { append: (input: any) => Promise<{ id: string; hash: string }> };
  resolveUser: (tenantCode: string, email: string) => Promise<any>;
}

type Handler = (req: Request, res: Response, ctx: ModuleContext, user: any) => Promise<void>;

function fail(res: Response, status: number, message: string): void {
  res.status(status).json({ error: message });
}

function requirePermission(res: Response, user: any, permission: string): boolean {
  if (!user?.permissions?.includes(permission)) {
    fail(res, 403, permission + " required");
    return false;
  }
  return true;
}

export function register(router: Router, ctx: ModuleContext): void {
  const wrap = (handler: Handler) => async (req: Request, res: Response, next: NextFunction) => {
    try {
      const tenantCode = String(req.headers["x-tenant-code"] ?? "demo");
      const email = String(req.headers["x-user-email"] ?? "");
      const user = await ctx.resolveUser(tenantCode, email);
      await handler(req, res, ctx, user);
    } catch (err) {
      next(err);
    }
  };

  router.get("/voyages", wrap(async (_req, res, c, user) => {
    if (!requirePermission(res, user, "voyage.read")) return;
    const rows = await c.withTenant(user.tenantId, async (client) => (await client.query(
      "select v.id, v.number, v.status, v.planned_start, v.planned_end, vs.name as vessel, v.vessel_id from mod_voyage.voyage v join core.vessel vs on vs.id = v.vessel_id order by v.number desc"
    )).rows);
    const legs = await c.withTenant(user.tenantId, async (client) => (await client.query(
      "select voyage_id, count(*)::int as total from mod_voyage.voyage_leg group by voyage_id"
    )).rows);
    const byVoyage = new Map(legs.map((l: any) => [l.voyage_id, Number(l.total)]));
    res.json({ items: rows.map((r: any) => ({ ...r, legsTotal: byVoyage.get(r.id) ?? 0 })) });
  }));

  router.post("/voyages", wrap(async (req, res, c, user) => {
    if (!requirePermission(res, user, "voyage.write")) return;
    const { vesselId, number, plannedStart, plannedEnd } = req.body ?? {};
    if (!vesselId || !number) return fail(res, 400, "vesselId and number are required");
    const created = await c.withTenant(user.tenantId, async (client) => {
      const vessel = await client.query("select id from core.vessel where id = $1", [vesselId]);
      if (vessel.rowCount === 0) return null;
      return (await client.query(
        "insert into mod_voyage.voyage (tenant_id, vessel_id, number, planned_start, planned_end) values ($1,$2,$3,$4,$5) returning id, number, status",
        [user.tenantId, vesselId, number, plannedStart ?? null, plannedEnd ?? null]
      )).rows[0];
    });
    if (!created) return fail(res, 400, "vessel not found");
    await c.audit.append({ tenantId: user.tenantId, actorEmail: user.email, action: "voyage.created", entityType: "voyage", entityId: created.id, payload: { number } });
    res.status(201).json(created);
  }));

  router.get("/voyages/:id", wrap(async (req, res, c, user) => {
    if (!requirePermission(res, user, "voyage.read")) return;
    const detail = await c.withTenant(user.tenantId, async (client) => {
      const voyage = await client.query("select * from mod_voyage.voyage where id = $1", [req.params.id]);
      if (voyage.rowCount === 0) return null;
      const legs = await client.query("select * from mod_voyage.voyage_leg where voyage_id = $1 order by seq", [req.params.id]);
      const calls = await client.query("select * from mod_voyage.port_call where voyage_id = $1 order by seq", [req.params.id]);
      const reports = await client.query("select * from mod_voyage.noon_report where voyage_id = $1 order by reported_at desc", [req.params.id]);
      return { voyage: voyage.rows[0], legs: legs.rows, calls: calls.rows, reports: reports.rows };
    });
    if (!detail) return fail(res, 404, "voyage not found");
    res.json({ ...detail, progress: voyageProgress(detail.legs.length, detail.legs.length) });
  }));

  router.post("/voyages/:id/legs", wrap(async (req, res, c, user) => {
    if (!requirePermission(res, user, "voyage.write")) return;
    const { seq, fromPortId, toPortId, distanceNm, eta, etd } = req.body ?? {};
    if (!seq || !fromPortId || !toPortId) return fail(res, 400, "seq, fromPortId, toPortId are required");
    const row = await c.withTenant(user.tenantId, async (client) => (await client.query(
      "insert into mod_voyage.voyage_leg (tenant_id, voyage_id, seq, from_port_id, to_port_id, distance_nm, eta, etd) values ($1,$2,$3,$4,$5,$6,$7,$8) returning id, seq",
      [user.tenantId, req.params.id, seq, fromPortId, toPortId, distanceNm ?? null, eta ?? null, etd ?? null]
    )).rows[0]);
    res.status(201).json(row);
  }));

  router.post("/voyages/:id/port-calls", wrap(async (req, res, c, user) => {
    if (!requirePermission(res, user, "voyage.write")) return;
    const { seq, portId, arrivedAt, departedAt, sof } = req.body ?? {};
    if (!seq || !portId) return fail(res, 400, "seq and portId are required");
    const row = await c.withTenant(user.tenantId, async (client) => (await client.query(
      "insert into mod_voyage.port_call (tenant_id, voyage_id, seq, port_id, arrived_at, departed_at, sof) values ($1,$2,$3,$4,$5,$6,$7) returning id, seq",
      [user.tenantId, req.params.id, seq, portId, arrivedAt ?? null, departedAt ?? null, sof ?? []]
    )).rows[0]);
    res.status(201).json(row);
  }));

  router.post("/voyages/:id/noon-reports", wrap(async (req, res, c, user) => {
    if (!requirePermission(res, user, "voyage.write")) return;
    const input: NoonReportInput & { operationId?: string } = req.body ?? {};
    const errors = validateNoonReport(input);
    if (errors.length > 0) return fail(res, 400, errors.join("; "));
    const existing = input.operationId ? await c.withTenant(user.tenantId, async (client) => (await client.query(
      "select id, version from mod_voyage.noon_report where operation_id = $1", [input.operationId]
    )).rows[0]) : null;
    if (existing) { res.json({ ...existing, idempotent: true }); return; }
    const row = await c.withTenant(user.tenantId, async (client) => (await client.query(
      "insert into mod_voyage.noon_report (tenant_id, voyage_id, reported_at, position_lat, position_lon, speed_kn, distance_nm, rob_mt, consumption_mt, weather, operation_id) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning id, version",
      [user.tenantId, req.params.id, input.reportedAt, input.lat ?? null, input.lon ?? null, input.speedKn ?? null, input.distanceNm ?? null, input.robMt ?? null, input.consumptionMt ?? null, (input as any).weather ?? null, input.operationId ?? null]
    )).rows[0]);
    res.status(201).json(row);
  }));

  router.post("/voyages/:id/status", wrap(async (req, res, c, user) => {
    if (!requirePermission(res, user, "voyage.write")) return;
    const target = String(req.body?.status ?? "");
    const current = await c.withTenant(user.tenantId, async (client) => (await client.query(
      "select status from mod_voyage.voyage where id = $1", [req.params.id]
    )).rows[0]);
    if (!current) return fail(res, 404, "voyage not found");
    if (!canTransition(current.status, target as any)) return fail(res, 409, "transition " + current.status + " -> " + target + " is not allowed");
    await c.withTenant(user.tenantId, async (client) => client.query(
      "update mod_voyage.voyage set status = $1, updated_at = now() where id = $2", [target, req.params.id]
    ));
    await c.audit.append({ tenantId: user.tenantId, actorEmail: user.email, action: "voyage.status", entityType: "voyage", entityId: req.params.id, payload: { from: current.status, to: target } });
    res.json({ ok: true, status: target });
  }));
}