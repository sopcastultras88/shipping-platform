import type { NextFunction, Request, Response, Router } from "express";
import { canTransition, validateNoonReport, voyageProgress, type NoonReportInput } from "./logic";
import { computeEstimate, legsFromPorts, nextVoyageNumber, validateRoute, validateSchedule, validateTerms } from "./estimate";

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

  router.post("/voyages/estimate", wrap(async (req, res, c, user) => {
    if (!requirePermission(res, user, "voyage.read")) return;
    const b = req.body ?? {};
    const errors = [...validateTerms(b.terms ?? {}), ...validateSchedule(b.plannedStart, b.plannedEnd)];
    if (errors.length) return fail(res, 400, errors.join("; "));
    res.json(computeEstimate({ terms: b.terms, costs: b.costs ?? [], fuel: b.fuel ?? [], plannedStart: b.plannedStart, plannedEnd: b.plannedEnd }));
  }));

  router.post("/voyages/full", wrap(async (req, res, c, user) => {
    if (!requirePermission(res, user, "voyage.write")) return;
    const b = req.body ?? {};
    const errors = [
      ...validateTerms(b.terms ?? {}),
      ...validateSchedule(b.plannedStart, b.plannedEnd),
      ...validateRoute(b.loadPortId, b.dischargePortId, b.viaPortIds ?? [])
    ];
    if (!b.vesselId) errors.push("vesselId is required");
    if (errors.length) return fail(res, 400, errors.join("; "));
    const ports: string[] = [b.loadPortId, ...(b.viaPortIds ?? []), b.dischargePortId];
    const result = await c.withTenant(user.tenantId, async (client) => {
      const existing = (await client.query("select number from mod_voyage.voyage where vessel_id = $1", [b.vesselId])).rows;
      const year = new Date(b.plannedStart ?? Date.now()).getUTCFullYear();
      const number = b.number && String(b.number).trim() ? String(b.number).trim() : nextVoyageNumber(existing.map((r: any) => String(r.number)), year);
      const clash = await client.query("select id from mod_voyage.voyage where number = $1", [number]);
      if (clash.rowCount) return { error: 409, message: "voyage number already exists" };
      const overlap = await client.query(
        "select id from mod_voyage.voyage where vessel_id = $1 and status in ('planned','in_progress') and coalesce(planned_start, current_date) <= coalesce($3::date, current_date) and coalesce(planned_end, current_date) >= coalesce($2::date, current_date)",
        [b.vesselId, b.plannedStart ?? null, b.plannedEnd ?? null]
      );
      if (overlap.rowCount) return { error: 409, message: "vessel is already booked for these dates" };
      const voyage = (await client.query(
        "insert into mod_voyage.voyage (tenant_id, vessel_id, number, status, planned_start, planned_end) values ($1,$2,$3,'planned',$4,$5) returning id, number",
        [user.tenantId, b.vesselId, number, b.plannedStart ?? null, b.plannedEnd ?? null]
      )).rows[0];
      let seq = 1;
      for (const leg of legsFromPorts(ports)) {
        await client.query("insert into mod_voyage.voyage_leg (tenant_id, voyage_id, seq, from_port_id, to_port_id) values ($1,$2,$3,$4,$5)", [user.tenantId, voyage.id, seq, leg.from, leg.to]);
        seq += 1;
      }
      seq = 1;
      for (const portId of ports) {
        await client.query("insert into mod_voyage.port_call (tenant_id, voyage_id, port_id, seq) values ($1,$2,$3,$4)", [user.tenantId, voyage.id, portId, seq]);
        seq += 1;
      }
      const t = b.terms;
      await client.query(
        "insert into mod_voyage.voyage_terms (tenant_id, voyage_id, charterer_id, contract_id, cargo_name, cargo_type, quantity, unit_code, freight_basis, freight_rate, currency, fx_rate, commission_pct, remarks) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)",
        [user.tenantId, voyage.id, t.chartererId ?? null, t.contractId ?? null, t.cargoName ?? null, t.cargoType ?? null, t.quantity ?? null, t.unitCode ?? null, t.freightBasis, t.freightRate, t.currency, t.fxRate ?? 1, t.commissionPct ?? 0, t.remarks ?? null]
      );
      for (const cost of b.costs ?? []) {
        await client.query(
          "insert into mod_finance.voyage_cost (tenant_id, voyage_id, category, amount, currency, fx_rate, note, status, is_planned, source) values ($1,$2,$3,$4,$5,$6,$7,'draft',true,'estimate')",
          [user.tenantId, voyage.id, cost.category, cost.amount, t.currency, t.fxRate ?? 1, cost.note ?? null]
        );
      }
      let fuelCost = 0;
      for (const f of b.fuel ?? []) {
        await client.query(
          "insert into mod_fuel.voyage_plan (tenant_id, voyage_id, fuel_type, planned_mt) values ($1,$2,$3,$4) on conflict (voyage_id, fuel_type) do update set planned_mt = excluded.planned_mt",
          [user.tenantId, voyage.id, f.fuelType, f.plannedMt]
        );
        fuelCost += Number(f.plannedMt) * Number(f.pricePerMt);
      }
      if (fuelCost > 0) {
        await client.query(
          "insert into mod_finance.voyage_cost (tenant_id, voyage_id, category, amount, currency, fx_rate, note, status, is_planned, source) values ($1,$2,'fuel',$3,$4,$5,'план расхода топлива','draft',true,'estimate')",
          [user.tenantId, voyage.id, Math.round(fuelCost * 100) / 100, t.currency, t.fxRate ?? 1]
        );
      }
      return { voyage };
    });
    if ((result as any).error) {
      const r = result as any;
      return fail(res, r.error, r.message);
    }
    const created = (result as any).voyage;
    const estimate = computeEstimate({ terms: b.terms, costs: b.costs ?? [], fuel: b.fuel ?? [], plannedStart: b.plannedStart, plannedEnd: b.plannedEnd });
    await c.audit.append({ tenantId: user.tenantId, actorEmail: user.email, action: "voyage.created", entityType: "voyage", entityId: created.id, payload: { number: created.number } });
    res.status(201).json({ voyageId: created.id, number: created.number, estimate });
  }));

  router.get("/voyages/:id/estimate", wrap(async (req, res, c, user) => {
    if (!requirePermission(res, user, "voyage.read")) return;
    const data = await c.withTenant(user.tenantId, async (client) => {
      const voyage = (await client.query("select id, number, planned_start, planned_end from mod_voyage.voyage where id = $1", [req.params.id])).rows[0];
      if (!voyage) return null;
      const terms = (await client.query("select * from mod_voyage.voyage_terms where voyage_id = $1", [req.params.id])).rows[0];
      const costs = (await client.query("select category, amount from mod_finance.voyage_cost where voyage_id = $1 and is_planned", [req.params.id])).rows;
      const calls = (await client.query("select id, port_id, seq from mod_voyage.port_call where voyage_id = $1 order by seq", [req.params.id])).rows;
      return { voyage, terms, costs, calls };
    });
    if (!data) return fail(res, 404, "voyage not found");
    if (!data.terms) return fail(res, 409, "voyage has no commercial terms");
    const estimate = computeEstimate({
      terms: {
        quantity: data.terms.quantity === null ? null : Number(data.terms.quantity),
        unitCode: data.terms.unit_code,
        freightBasis: data.terms.freight_basis,
        freightRate: Number(data.terms.freight_rate),
        currency: data.terms.currency,
        fxRate: Number(data.terms.fx_rate),
        commissionPct: Number(data.terms.commission_pct)
      },
      fuelCostOverride: data.costs.filter((r: any) => r.category === "fuel").reduce((a: number, r: any) => a + Number(r.amount), 0),
      costs: data.costs.filter((r: any) => r.category !== "fuel").map((r: any) => ({ category: r.category, amount: Number(r.amount) })),
      plannedStart: data.voyage.planned_start,
      plannedEnd: data.voyage.planned_end
    });
    res.json({ voyageId: data.voyage.id, number: data.voyage.number, estimate });
  }));

  router.patch("/voyages/:id/terms", wrap(async (req, res, c, user) => {
    if (!requirePermission(res, user, "voyage.write")) return;
    const b = req.body ?? {};
    const errors = validateTerms({ freightBasis: b.freightBasis, freightRate: b.freightRate, currency: b.currency, quantity: b.quantity, unitCode: b.unitCode, fxRate: b.fxRate, commissionPct: b.commissionPct });
    if (errors.length) return fail(res, 400, errors.join("; "));
    const changed = await c.withTenant(user.tenantId, async (client) => (await client.query(
      "update mod_voyage.voyage_terms set cargo_name = coalesce($1, cargo_name), cargo_type = coalesce($2, cargo_type), quantity = coalesce($3, quantity), unit_code = coalesce($4, unit_code), freight_basis = $5, freight_rate = $6, currency = $7, fx_rate = coalesce($8, fx_rate), commission_pct = coalesce($9, commission_pct), remarks = coalesce($10, remarks), updated_at = now() where voyage_id = $11 returning voyage_id",
      [b.cargoName ?? null, b.cargoType ?? null, b.quantity ?? null, b.unitCode ?? null, b.freightBasis, b.freightRate, b.currency, b.fxRate ?? null, b.commissionPct ?? null, b.remarks ?? null, req.params.id]
    )).rowCount);
    if (!changed) return fail(res, 404, "voyage terms not found");
    res.json({ ok: true });
  }));

  router.get("/voyages/:id/history", wrap(async (req, res, c, user) => {
    if (!requirePermission(res, user, "voyage.read")) return;
    const rows = await c.withTenant(user.tenantId, async (client) => (await client.query(
      "select a.id, a.actor_email, a.action, a.entity_type, a.created_at, a.hash, a.prev_hash from core.audit_event a left join mod_finance.voyage_cost vc on a.entity_type = 'voyage_cost' and vc.id::text = a.entity_id where (a.entity_type = 'voyage' and a.entity_id = $1) or (a.entity_type = 'voyage_cost' and vc.voyage_id::text = $1) or (a.entity_type = 'voyage_terms' and a.entity_id = $1) order by a.id desc limit 50",
      [req.params.id]
    )).rows);
    res.json({ voyageId: req.params.id, items: rows });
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