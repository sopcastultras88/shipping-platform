import type { NextFunction, Request, Response, Router } from "express";
import { daysLeft, dedupeKey, severityFor, sortAlerts, toDay, validateThreshold } from "./logic";

export const manifest = { id: "notify", name: "Notifications", version: "1.0.0", coreApi: "^1", schema: "mod_notify" };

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

// Источники читаются только на чтение и только по текущему тенанту (RLS).
// Это осознанный компромисс текущего среза: позже источники станут событиями модулей.
interface Source { sql: string; params?: (rule: { threshold_days: number; threshold_value: number }) => unknown[]; }
const SOURCES: Record<string, Source> = {
  "docs.expiring": {
    sql: "select d.id, d.title as title, d.expires_on as due_on, 'document' as entity_type from mod_docs.document d where d.status = 'active' and d.expires_on is not null and d.expires_on <= current_date + make_interval(days => $1::int)",
    params: (r) => [r.threshold_days]
  },
  "crm.contract_expiring": {
    sql: "select c.id, c.number as title, c.valid_to as due_on, 'contract' as entity_type from mod_crm.contract c where c.status = 'active' and c.valid_to is not null and c.valid_to <= current_date + make_interval(days => $1::int)",
    params: (r) => [r.threshold_days]
  },
  "finance.invoice_due": {
    sql: "select i.id, i.number as title, i.due_date as due_on, 'invoice' as entity_type from mod_finance.invoice i where i.status = 'issued' and i.due_date is not null and i.due_date <= current_date + make_interval(days => $1::int)",
    params: (r) => [r.threshold_days]
  },
  "crew.document_expiring": {
    sql: "select d.id, d.kind as title, d.expires_on as due_on, 'seafarer_document' as entity_type from mod_crew.document d where d.expires_on <= current_date + make_interval(days => $1::int)",
    params: (r) => [r.threshold_days]
  },
  "charter.statement_draft": {
    sql: "select s.id, 'Расчёт сталийного времени' as title, null::date as due_on, 'statement' as entity_type from mod_charter.statement s where s.status = 'draft'"
  },
  "fuel.variance": {
    sql: "select v.id, v.number || ' · расход топлива выше плана' as title, null::date as due_on, 'voyage' as entity_type, 'план ' || round(pl.planned, 1) || ' т, факт ' || round(cc.consumed, 1) || ' т, расхождение ' || round((cc.consumed / pl.planned - 1) * 100, 1) || '%' as body, case when cc.consumed > pl.planned * (1 + 1.5 * $1::numeric / 100) then 'critical' else 'warning' end as severity from mod_voyage.voyage v join (select voyage_id, sum(planned_mt) as planned from mod_fuel.voyage_plan group by voyage_id) pl on pl.voyage_id = v.id join (select voyage_id, sum(quantity_mt) as consumed from mod_fuel.consumption group by voyage_id) cc on cc.voyage_id = v.id where pl.planned > 0 and cc.consumed > pl.planned * (1 + $1::numeric / 100)",
    params: (r) => [r.threshold_value]
  },
  "finance.cost_variance": {
    sql: "select v.id, v.number || ' · затраты выше сметы' as title, null::date as due_on, 'voyage' as entity_type, 'план ' || round(pl.planned, 0) || ', факт ' || round(ac.actual, 0) || ', превышение ' || round((ac.actual / pl.planned - 1) * 100, 1) || '%' as body, case when ac.actual > pl.planned * (1 + 1.5 * $1::numeric / 100) then 'critical' else 'warning' end as severity from mod_voyage.voyage v join (select voyage_id, sum(amount * fx_rate) as planned from mod_finance.voyage_cost where is_planned group by voyage_id) pl on pl.voyage_id = v.id join (select voyage_id, sum(amount * fx_rate) as actual from mod_finance.voyage_cost where not is_planned and status = 'approved' group by voyage_id) ac on ac.voyage_id = v.id where pl.planned > 0 and ac.actual > pl.planned * (1 + $1::numeric / 100)",
    params: (r) => [r.threshold_value]
  }
};
export function register(router: Router, ctx: ModuleContext): void {
  const wrap = (h: Handler) => async (req: Request, res: Response, next: NextFunction) => {
    try {
      const code = String(req.headers["x-tenant-code"] ?? "demo");
      const email = String(req.headers["x-user-email"] ?? "");
      await h(req, res, ctx, await ctx.resolveUser(code, email));
    } catch (e) { next(e); }
  };

  async function scan(tenantId: string): Promise<number> {
    return ctx.withTenant(tenantId, async (cl) => {
      const rules = (await cl.query("select code, threshold_days, threshold_value, enabled from mod_notify.rule where enabled")).rows;
      let created = 0;
      for (const rule of rules) {
        const src = SOURCES[rule.code];
        if (!src) continue;
        const rows = (await cl.query(src.sql, src.params ? src.params({ threshold_days: Number(rule.threshold_days), threshold_value: Number(rule.threshold_value) }) : [])).rows;
        for (const row of rows) {
          const due = toDay(row.due_on);
          const severity = row.severity ?? severityFor(due ? daysLeft(due) : null);
          const key = dedupeKey(rule.code, row.entity_type, String(row.id), due);
          const inserted = await cl.query(
            "insert into mod_notify.alert (tenant_id, rule_code, dedupe_key, entity_type, entity_id, title, body, severity, due_on) values ($1,$2,$3,$4,$5,$6,$7,$8,$9) on conflict (tenant_id, dedupe_key) do update set severity = excluded.severity, body = excluded.body, updated_at = now() where mod_notify.alert.status = 'open' returning (xmax = 0) as is_new",
            [tenantId, rule.code, key, row.entity_type, row.id, String(row.title), row.body ?? null, severity, due]
          );
          created += inserted.rows.filter((r: any) => r.is_new).length;
        }
      }
      return created;
    });
  }

  router.post("/scan", wrap(async (_req, res, c, user) => {
    if (!allow(res, user, "notify.write")) return;
    const created = await scan(user.tenantId);
    res.json({ ok: true, created });
  }));

  router.get("/alerts", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "notify.read")) return;
    if (req.query.scan !== "0") await scan(user.tenantId);
    const status = String(req.query.status ?? "open");
    const rows = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "select a.id, a.rule_code, a.title, a.body, a.severity, a.due_on, a.status, a.entity_type, a.entity_id, a.handled_by, a.created_at from mod_notify.alert a where ($1 = 'all' or a.status = $1) order by a.created_at desc limit 300",
      [status]
    )).rows);
    res.json({ items: sortAlerts(rows as any[]) });
  }));

  router.get("/summary", wrap(async (_req, res, c, user) => {
    if (!allow(res, user, "notify.read")) return;
    await scan(user.tenantId);
    const counts = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "select severity, count(*)::int as n from mod_notify.alert where status = 'open' group by severity"
    )).rows);
    const by: Record<string, number> = { info: 0, warning: 0, critical: 0 };
    for (const r of counts) by[String(r.severity)] = Number(r.n);
    res.json({ ...by, total: by.info + by.warning + by.critical });
  }));

  router.post("/alerts/:id/ack", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "notify.write")) return;
    const changed = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "update mod_notify.alert set status = 'ack', handled_by = $1, updated_at = now() where id = $2 and status = 'open' returning id",
      [user.email, req.params.id]
    )).rowCount);
    if (!changed) return fail(res, 409, "alert is not open");
    res.json({ ok: true, status: "ack" });
  }));

  router.post("/alerts/:id/close", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "notify.approve")) return;
    const changed = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "update mod_notify.alert set status = 'closed', handled_by = $1, updated_at = now() where id = $2 and status in ('open','ack') returning id",
      [user.email, req.params.id]
    )).rowCount);
    if (!changed) return fail(res, 409, "alert is already closed");
    await c.audit.append({ tenantId: user.tenantId, actorEmail: user.email, action: "alert.closed", entityType: "alert", entityId: req.params.id });
    res.json({ ok: true, status: "closed" });
  }));

  router.get("/rules", wrap(async (_req, res, c, user) => {
    if (!allow(res, user, "notify.read")) return;
    const rows = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "select code, title, source, threshold_days, enabled from mod_notify.rule order by code"
    )).rows);
    res.json({ items: rows });
  }));

  router.post("/rules/:code/threshold", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "notify.approve")) return;
    const errors = validateThreshold(req.body?.thresholdDays);
    if (errors.length) return fail(res, 400, errors.join("; "));
    const changed = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "update mod_notify.rule set threshold_days = $1 where code = $2 returning code, threshold_days",
      [Number(req.body.thresholdDays), req.params.code]
    )).rows[0]);
    if (!changed) return fail(res, 404, "rule not found");
    res.json(changed);
  }));
}
