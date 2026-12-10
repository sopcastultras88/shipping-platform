import type { NextFunction, Request, Response, Router } from "express";
import { canTransition, closeBlockers, severityWeight, validateIncident } from "./logic";

export const manifest = { id: "hse", name: "HSE / ISM", version: "1.0.0", coreApi: "^1", schema: "mod_hse" };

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
    if (!allow(res, user, "hse.read")) return;
    const data = await c.withTenant(user.tenantId, async (cl) => {
      const inc = (await cl.query("select status, severity from mod_hse.incident")).rows;
      const capas = (await cl.query("select status, due_date from mod_hse.capa")).rows;
      const audits = (await cl.query("select status from mod_hse.audit_record")).rows;
      return { inc, capas, audits };
    });
    const open = data.inc.filter((i: any) => i.status !== "closed");
    const overdue = data.capas.filter((c: any) => c.status === "open" && c.due_date && new Date(c.due_date).getTime() < Date.now());
    res.json({
      openIncidents: open.length,
      criticalOpen: open.filter((i: any) => i.severity === "critical").length,
      openCapa: data.capas.filter((c: any) => c.status === "open").length,
      overdueCapa: overdue.length,
      plannedAudits: data.audits.filter((a: any) => a.status === "planned").length
    });
  }));

  router.get("/incidents", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "hse.read")) return;
    const rows = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "select i.id, i.kind, i.severity, i.status, i.description, i.occurred_at, i.reported_by, v.name as vessel from mod_hse.incident i join core.vessel v on v.id = i.vessel_id where ($1::text is null or i.status = $1) order by i.occurred_at desc limit 200",
      [req.query.status ?? null]
    )).rows);
    res.json({ items: rows.map((r: any) => ({ ...r, weight: severityWeight(r.severity) })) });
  }));

  router.post("/incidents", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "hse.write")) return;
    const b = req.body ?? {};
    const errors = validateIncident(b);
    if (!b.vesselId) errors.push("vesselId is required");
    if (errors.length) return fail(res, 400, errors.join("; "));
    const row = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "insert into mod_hse.incident (tenant_id, vessel_id, kind, severity, description, occurred_at, reported_by) values ($1,$2,$3,$4,$5,$6,$7) returning id, status",
      [user.tenantId, b.vesselId, b.kind, b.severity, b.description, b.occurredAt, user.email]
    )).rows[0]);
    await c.audit.append({ tenantId: user.tenantId, actorEmail: user.email, action: "incident.reported", entityType: "incident", entityId: row.id, payload: { kind: b.kind, severity: b.severity } });
    res.status(201).json(row);
  }));

  router.get("/incidents/:id", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "hse.read")) return;
    const data = await c.withTenant(user.tenantId, async (cl) => {
      const inc = (await cl.query("select * from mod_hse.incident where id = $1", [req.params.id])).rows[0];
      if (!inc) return null;
      const capas = (await cl.query("select * from mod_hse.capa where incident_id = $1 order by created_at", [req.params.id])).rows;
      return { incident: inc, capas };
    });
    if (!data) return fail(res, 404, "incident not found");
    res.json(data);
  }));

  router.post("/incidents/:id/investigate", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "hse.write")) return;
    const rootCause = String(req.body?.rootCause ?? "").trim();
    if (!rootCause) return fail(res, 400, "rootCause is required");
    const cur = await c.withTenant(user.tenantId, async (cl) => (await cl.query("select status from mod_hse.incident where id = $1", [req.params.id])).rows[0]);
    if (!cur) return fail(res, 404, "incident not found");
    const target = cur.status === "reported" ? "investigating" : "capa";
    if (!canTransition(cur.status, target)) return fail(res, 409, "transition " + cur.status + " -> " + target + " is not allowed");
    await c.withTenant(user.tenantId, async (cl) => cl.query("update mod_hse.incident set status = $1, root_cause = $2, updated_at = now() where id = $3", [target, rootCause, req.params.id]));
    await c.audit.append({ tenantId: user.tenantId, actorEmail: user.email, action: "incident.investigated", entityType: "incident", entityId: req.params.id, payload: { to: target } });
    res.json({ ok: true, status: target });
  }));

  router.post("/incidents/:id/capa", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "hse.write")) return;
    const b = req.body ?? {};
    if (!b.description) return fail(res, 400, "description is required");
    const row = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "insert into mod_hse.capa (tenant_id, incident_id, description, owner, due_date) values ($1,$2,$3,$4,$5) returning id, status",
      [user.tenantId, req.params.id, b.description, b.owner ?? null, b.dueDate ?? null]
    )).rows[0]);
    // Добавление CAPA переводит инцидент в стадию корректирующих действий.
    await c.withTenant(user.tenantId, async (cl) => cl.query(
      "update mod_hse.incident set status = 'capa', updated_at = now() where id = $1 and status = 'investigating'",
      [req.params.id]
    ));
    res.status(201).json(row);
  }));

  router.post("/capas/:id/done", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "hse.write")) return;
    const changed = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "update mod_hse.capa set status = 'done', closed_at = now() where id = $1 and status = 'open' returning id",
      [req.params.id]
    )).rowCount);
    if (!changed) return fail(res, 409, "capa is not open");
    res.json({ ok: true, status: "done" });
  }));

  router.post("/incidents/:id/close", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "hse.approve")) return;
    const data = await c.withTenant(user.tenantId, async (cl) => {
      const inc = (await cl.query("select status, root_cause from mod_hse.incident where id = $1", [req.params.id])).rows[0];
      const capas = (await cl.query("select status from mod_hse.capa where incident_id = $1", [req.params.id])).rows;
      return { inc, capas };
    });
    if (!data.inc) return fail(res, 404, "incident not found");
    if (data.inc.status !== "capa") return fail(res, 409, "incident is not in capa stage");
    const blockers = closeBlockers(data.inc.root_cause, data.capas as any);
    if (blockers.length) return fail(res, 409, blockers.join("; "));
    await c.withTenant(user.tenantId, async (cl) => cl.query("update mod_hse.incident set status = 'closed', closed_at = now(), updated_at = now() where id = $1", [req.params.id]));
    await c.audit.append({ tenantId: user.tenantId, actorEmail: user.email, action: "incident.closed", entityType: "incident", entityId: req.params.id });
    res.json({ ok: true, status: "closed" });
  }));

  router.get("/audits", wrap(async (_req, res, c, user) => {
    if (!allow(res, user, "hse.read")) return;
    const rows = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "select a.id, a.kind, a.title, a.scheduled_on, a.completed_on, a.findings, a.status, v.name as vessel from mod_hse.audit_record a left join core.vessel v on v.id = a.vessel_id order by a.scheduled_on nulls last"
    )).rows);
    res.json({ items: rows });
  }));

  router.post("/audits", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "hse.approve")) return;
    const b = req.body ?? {};
    if (!b.kind || !b.title) return fail(res, 400, "kind and title are required");
    const row = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "insert into mod_hse.audit_record (tenant_id, vessel_id, kind, title, scheduled_on) values ($1,$2,$3,$4,$5) returning id, status",
      [user.tenantId, b.vesselId ?? null, b.kind, b.title, b.scheduledOn ?? null]
    )).rows[0]);
    res.status(201).json(row);
  }));
}
