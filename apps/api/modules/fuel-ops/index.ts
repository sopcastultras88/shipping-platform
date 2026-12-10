import type { NextFunction, Request, Response, Router } from "express";
import { averagePerDay, bunkerBalance, totalsByFuel, validateConsumption, voyageVariance, type ConsumptionRow } from "./logic";

export const manifest = { id: "fuel-ops", name: "Fuel & Emissions", version: "1.0.0", coreApi: "^1", schema: "mod_fuel" };

export interface ModuleContext {
  withTenant: (tenantId: string, fn: (client: any) => Promise<any>) => Promise<any>;
  query: (sql: string, params?: unknown[]) => Promise<any>;
  audit: { append: (input: any) => Promise<{ id: string; hash: string }> };
  resolveUser: (tenantCode: string, email: string) => Promise<any>;
}

type Handler = (req: Request, res: Response, ctx: ModuleContext, user: any) => Promise<void>;

function fail(res: Response, status: number, message: string): void { res.status(status).json({ error: message }); }

function allow(res: Response, user: any, permission: string): boolean {
  if (!user?.permissions?.includes(permission)) { fail(res, 403, permission + " required"); return false; }
  return true;
}

export function register(router: Router, ctx: ModuleContext): void {
  const wrap = (h: Handler) => async (req: Request, res: Response, next: NextFunction) => {
    try {
      const code = String(req.headers["x-tenant-code"] ?? "demo");
      const email = String(req.headers["x-user-email"] ?? "");
      await h(req, res, ctx, await ctx.resolveUser(code, email));
    } catch (e) { next(e); }
  };

  router.get("/consumption", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "fuel.read")) return;
    const rows = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "select id, voyage_id, day, fuel_type, quantity_mt from mod_fuel.consumption where ($1::uuid is null or voyage_id = $1) order by day desc limit 200",
      [req.query.voyageId ?? null]
    )).rows);
    res.json({ items: rows, totals: totalsByFuel(rows as ConsumptionRow[]), averagePerDay: averagePerDay(rows as ConsumptionRow[]) });
  }));

  router.post("/consumption", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "fuel.write")) return;
    const body = req.body ?? {};
    const errors = validateConsumption(body);
    if (!body.voyageId || !body.vesselId) errors.push("voyageId and vesselId are required");
    if (errors.length) return fail(res, 400, errors.join("; "));
    const row = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "insert into mod_fuel.consumption (tenant_id, voyage_id, vessel_id, day, fuel_type, quantity_mt, operation_id) values ($1,$2,$3,$4,$5,$6,$7) on conflict (voyage_id, day, fuel_type) do update set quantity_mt = excluded.quantity_mt returning id, day, fuel_type, quantity_mt",
      [user.tenantId, body.voyageId, body.vesselId, body.day, body.fuelType, body.quantityMt, body.operationId ?? null]
    )).rows[0]);
    await c.audit.append({ tenantId: user.tenantId, actorEmail: user.email, action: "fuel.consumptionRecorded", entityType: "consumption", entityId: row.id, payload: { day: body.day, mt: body.quantityMt } });
    res.status(201).json(row);
  }));

  router.get("/rob", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "fuel.read")) return;
    const rows = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "select distinct on (tank) tank, fuel_type, quantity_mt, reading_at from mod_fuel.rob_reading where vessel_id = $1 order by tank, reading_at desc",
      [req.query.vesselId ?? null]
    )).rows);
    const total = rows.reduce((acc: number, r: any) => acc + Number(r.quantity_mt), 0);
    res.json({ items: rows, totalMt: Math.round(total * 1000) / 1000 });
  }));

  router.post("/rob", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "fuel.write")) return;
    const body = req.body ?? {};
    if (!body.vesselId || !body.tank || !body.fuelType || body.quantityMt === undefined) return fail(res, 400, "vesselId, tank, fuelType and quantityMt are required");
    const row = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "insert into mod_fuel.rob_reading (tenant_id, vessel_id, tank, fuel_type, quantity_mt, reading_at, operation_id) values ($1,$2,$3,$4,$5,$6,$7) returning id, tank, quantity_mt",
      [user.tenantId, body.vesselId, body.tank, body.fuelType, body.quantityMt, body.readingAt ?? new Date().toISOString(), body.operationId ?? null]
    )).rows[0]);
    res.status(201).json(row);
  }));

  router.get("/bunker-plans", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "fuel.read")) return;
    const rows = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "select p.id, p.voyage_id, p.planned_mt, p.status, coalesce(sum(r.received_mt), 0) as received_mt from mod_fuel.bunker_plan p left join mod_fuel.bunker_receipt r on r.plan_id = p.id where ($1::uuid is null or p.voyage_id = $1) group by p.id order by p.created_at desc",
      [req.query.voyageId ?? null]
    )).rows);
    res.json({ items: rows.map((r: any) => ({ ...r, balance: bunkerBalance(Number(r.planned_mt), Number(r.received_mt)) })) });
  }));

  router.post("/bunker-plans", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "fuel.write")) return;
    const body = req.body ?? {};
    if (!body.voyageId || !body.vesselId || !body.plannedMt) return fail(res, 400, "voyageId, vesselId and plannedMt are required");
    const row = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "insert into mod_fuel.bunker_plan (tenant_id, voyage_id, vessel_id, port_id, planned_mt) values ($1,$2,$3,$4,$5) returning id, planned_mt, status",
      [user.tenantId, body.voyageId, body.vesselId, body.portId ?? null, body.plannedMt]
    )).rows[0]);
    res.status(201).json(row);
  }));

  router.post("/bunker-receipts", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "fuel.write")) return;
    const body = req.body ?? {};
    if (!body.planId || !body.receivedMt) return fail(res, 400, "planId and receivedMt are required");
    const row = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "insert into mod_fuel.bunker_receipt (tenant_id, plan_id, received_mt, density, sulphur_pct, received_at, operation_id) values ($1,$2,$3,$4,$5,$6,$7) returning id, received_mt",
      [user.tenantId, body.planId, body.receivedMt, body.density ?? null, body.sulphurPct ?? null, body.receivedAt ?? new Date().toISOString(), body.operationId ?? null]
    )).rows[0]);
    await c.withTenant(user.tenantId, async (cl) => cl.query("update mod_fuel.bunker_plan set status = 'received' where id = $1", [body.planId]));
    await c.audit.append({ tenantId: user.tenantId, actorEmail: user.email, action: "fuel.bunkerReceived", entityType: "bunker_plan", entityId: body.planId, payload: { mt: body.receivedMt } });
    res.status(201).json(row);
  }));

  router.get("/voyages/:voyageId/variance", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "fuel.read")) return;
    const threshold = Number(req.query.threshold ?? 10);
    const rows = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "select p.fuel_type, p.planned_mt, coalesce(cc.consumed, 0) as consumed_mt from mod_fuel.voyage_plan p left join (select fuel_type, sum(quantity_mt) as consumed from mod_fuel.consumption where voyage_id = $1 group by fuel_type) cc on cc.fuel_type = p.fuel_type where p.voyage_id = $1",
      [req.params.voyageId]
    )).rows);
    res.json({ voyageId: req.params.voyageId, thresholdPct: threshold, ...voyageVariance(rows as any[], threshold) });
  }));

  router.post("/voyages/:voyageId/plan", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "fuel.write")) return;
    const b = req.body ?? {};
    if (!b.fuelType || !b.plannedMt || Number(b.plannedMt) <= 0) return fail(res, 400, "fuelType and positive plannedMt are required");
    const row = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "insert into mod_fuel.voyage_plan (tenant_id, voyage_id, fuel_type, planned_mt) values ($1,$2,$3,$4) on conflict (voyage_id, fuel_type) do update set planned_mt = excluded.planned_mt returning fuel_type, planned_mt",
      [user.tenantId, req.params.voyageId, b.fuelType, b.plannedMt]
    )).rows[0]);
    res.status(201).json(row);
  }));

  router.get("/report/:voyageId", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "fuel.read")) return;
    const voyageId = req.params.voyageId;
    const consumption = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "select day::text as day, fuel_type, quantity_mt from mod_fuel.consumption where voyage_id = $1 order by day", [voyageId]
    )).rows);
    const plans = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "select p.planned_mt, coalesce(sum(r.received_mt), 0) as received_mt from mod_fuel.bunker_plan p left join mod_fuel.bunker_receipt r on r.plan_id = p.id where p.voyage_id = $1 group by p.id", [voyageId]
    )).rows);
    const planned = plans.reduce((a: number, r: any) => a + Number(r.planned_mt), 0);
    const received = plans.reduce((a: number, r: any) => a + Number(r.received_mt), 0);
    const rows = consumption as ConsumptionRow[];
    res.json({
      voyageId,
      consumption: { totals: totalsByFuel(rows), averagePerDay: averagePerDay(rows), records: rows.length },
      bunkering: bunkerBalance(Math.round(planned * 1000) / 1000, Math.round(received * 1000) / 1000)
    });
  }));
}