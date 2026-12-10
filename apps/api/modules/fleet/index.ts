import type { NextFunction, Request, Response, Router } from "express";
import { canTransition, certificateState, daysUntil, isOverdue, nextDue } from "./logic";

export const manifest = { id: "fleet", name: "Fleet & Technical", version: "1.0.0", coreApi: "^1", schema: "mod_fleet" };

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

  router.get("/overview", wrap(async (_req, res, c, user) => {
    if (!allow(res, user, "fleet.read")) return;
    const data = await c.withTenant(user.tenantId, async (cl) => {
      const plans = (await cl.query("select next_due, title from mod_fleet.maintenance_plan")).rows;
      const certs = (await cl.query("select expires_on, kind, number from mod_fleet.certificate")).rows;
      const wo = (await cl.query("select status from mod_fleet.work_order")).rows;
      const defects = (await cl.query("select severity from mod_fleet.v_defects where status = 'open'")).rows;
      return { plans, certs, wo, defects };
    });
    const overdue = data.plans.filter((p: any) => isOverdue(p.next_due));
    const expiring = data.certs.filter((x: any) => certificateState(x.expires_on) !== "ok");
    res.json({
      overdueMaintenance: overdue.length,
      expiringCertificates: expiring.length,
      openWorkOrders: data.wo.filter((w: any) => w.status === "open" || w.status === "in_progress").length,
      openDefects: data.defects.length,
      overdueTitles: overdue.slice(0, 5).map((p: any) => p.title)
    });
  }));

  router.get("/maintenance-plans", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "fleet.read")) return;
    const rows = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "select p.id, p.title, p.interval_days, p.last_done, p.next_due, v.name as vessel, v.id as vessel_id from mod_fleet.maintenance_plan p join core.vessel v on v.id = p.vessel_id where ($1::uuid is null or p.vessel_id = $1) order by p.next_due nulls last",
      [req.query.vesselId ?? null]
    )).rows);
    res.json({ items: rows.map((r: any) => ({ ...r, overdue: isOverdue(r.next_due), daysLeft: r.next_due ? daysUntil(r.next_due) : null })) });
  }));

  router.post("/maintenance-plans", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "fleet.write")) return;
    const b = req.body ?? {};
    if (!b.vesselId || !b.title || !b.intervalDays) return fail(res, 400, "vesselId, title and intervalDays are required");
    const due = b.lastDone ? nextDue(String(b.lastDone), Number(b.intervalDays)) : null;
    const row = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "insert into mod_fleet.maintenance_plan (tenant_id, vessel_id, title, interval_days, last_done, next_due) values ($1,$2,$3,$4,$5,$6) returning id, title, next_due",
      [user.tenantId, b.vesselId, b.title, b.intervalDays, b.lastDone ?? null, due]
    )).rows[0]);
    await c.audit.append({ tenantId: user.tenantId, actorEmail: user.email, action: "maintenance.planCreated", entityType: "maintenance_plan", entityId: row.id });
    res.status(201).json(row);
  }));

  router.post("/maintenance-plans/:id/complete", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "fleet.write")) return;
    const doneOn = String(req.body?.doneOn ?? new Date().toISOString().slice(0, 10));
    const plan = await c.withTenant(user.tenantId, async (cl) => (await cl.query("select interval_days from mod_fleet.maintenance_plan where id = $1", [req.params.id])).rows[0]);
    if (!plan) return fail(res, 404, "plan not found");
    const due = nextDue(doneOn, Number(plan.interval_days));
    await c.withTenant(user.tenantId, async (cl) => cl.query("update mod_fleet.maintenance_plan set last_done = $1, next_due = $2 where id = $3", [doneOn, due, req.params.id]));
    await c.audit.append({ tenantId: user.tenantId, actorEmail: user.email, action: "maintenance.completed", entityType: "maintenance_plan", entityId: req.params.id, payload: { doneOn, due } });
    res.json({ ok: true, lastDone: doneOn, nextDue: due });
  }));

  router.get("/work-orders", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "fleet.read")) return;
    const rows = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "select w.id, w.title, w.status, w.assigned_to, w.due_date, v.name as vessel from mod_fleet.work_order w join core.vessel v on v.id = w.vessel_id where ($1::text is null or w.status = $1) order by w.created_at desc limit 200",
      [req.query.status ?? null]
    )).rows);
    res.json({ items: rows });
  }));

  router.post("/work-orders", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "fleet.write")) return;
    const b = req.body ?? {};
    if (!b.vesselId || !b.title) return fail(res, 400, "vesselId and title are required");
    const row = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "insert into mod_fleet.work_order (tenant_id, vessel_id, plan_id, defect_id, title, assigned_to, due_date) values ($1,$2,$3,$4,$5,$6,$7) returning id, status",
      [user.tenantId, b.vesselId, b.planId ?? null, b.defectId ?? null, b.title, b.assignedTo ?? null, b.dueDate ?? null]
    )).rows[0]);
    await c.audit.append({ tenantId: user.tenantId, actorEmail: user.email, action: "workOrder.created", entityType: "work_order", entityId: row.id, payload: { title: b.title } });
    res.status(201).json(row);
  }));

  router.post("/work-orders/:id/status", wrap(async (req, res, c, user) => {
    const target = String(req.body?.status ?? "");
    const need = target === "done" ? "fleet.approve" : "fleet.write";
    if (!allow(res, user, need)) return;
    const cur = await c.withTenant(user.tenantId, async (cl) => (await cl.query("select status from mod_fleet.work_order where id = $1", [req.params.id])).rows[0]);
    if (!cur) return fail(res, 404, "work order not found");
    if (!canTransition(cur.status, target as any)) return fail(res, 409, "transition " + cur.status + " -> " + target + " is not allowed");
    await c.withTenant(user.tenantId, async (cl) => cl.query("update mod_fleet.work_order set status = $1, closed_at = case when $1 = 'done' then now() else closed_at end, updated_at = now() where id = $2", [target, req.params.id]));
    await c.audit.append({ tenantId: user.tenantId, actorEmail: user.email, action: "workOrder." + target, entityType: "work_order", entityId: req.params.id, payload: { from: cur.status } });
    res.json({ ok: true, status: target });
  }));

  router.get("/certificates", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "fleet.read")) return;
    const rows = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "select c.id, c.kind, c.number, c.issued_on, c.expires_on, c.authority, v.name as vessel from mod_fleet.certificate c join core.vessel v on v.id = c.vessel_id order by c.expires_on",
      []
    )).rows);
    res.json({ items: rows.map((r: any) => ({ ...r, state: certificateState(r.expires_on), daysLeft: daysUntil(r.expires_on) })) });
  }));

  router.post("/certificates", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "fleet.write")) return;
    const b = req.body ?? {};
    if (!b.vesselId || !b.kind || !b.number || !b.expiresOn) return fail(res, 400, "vesselId, kind, number and expiresOn are required");
    const exists = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "select 1 from mod_fleet.certificate where vessel_id = $1 and kind = $2 and number = $3",
      [b.vesselId, b.kind, b.number]
    )).rowCount);
    if ((exists ?? 0) > 0) return fail(res, 409, "certificate already exists");
    const row = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "insert into mod_fleet.certificate (tenant_id, vessel_id, kind, number, issued_on, expires_on, authority) values ($1,$2,$3,$4,$5,$6,$7) returning id",
      [user.tenantId, b.vesselId, b.kind, b.number, b.issuedOn ?? null, b.expiresOn, b.authority ?? null]
    )).rows[0]);
    res.status(201).json(row);
  }));

  router.get("/drydocks", wrap(async (_req, res, c, user) => {
    if (!allow(res, user, "fleet.read")) return;
    const rows = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "select d.id, d.yard, d.planned_start, d.planned_end, d.status, v.name as vessel from mod_fleet.drydock d join core.vessel v on v.id = d.vessel_id order by d.planned_start nulls last"
    )).rows);
    res.json({ items: rows });
  }));

  router.post("/drydocks", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "fleet.approve")) return;
    const b = req.body ?? {};
    if (!b.vesselId || !b.yard) return fail(res, 400, "vesselId and yard are required");
    const row = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "insert into mod_fleet.drydock (tenant_id, vessel_id, yard, planned_start, planned_end) values ($1,$2,$3,$4,$5) returning id",
      [user.tenantId, b.vesselId, b.yard, b.plannedStart ?? null, b.plannedEnd ?? null]
    )).rows[0]);
    res.status(201).json(row);
  }));

  router.get("/defects", wrap(async (_req, res, c, user) => {
    if (!allow(res, user, "fleet.read")) return;
    const rows = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "select id, vessel_id, description, severity, status, created_at from mod_fleet.v_defects order by created_at desc limit 100"
    )).rows);
    res.json({ items: rows });
  }));
}
