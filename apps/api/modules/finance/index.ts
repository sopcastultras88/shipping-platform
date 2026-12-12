import type { NextFunction, Request, Response, Router } from "express";
import { costVariance, margin, outstanding, tce, toBase, validateCost, voyageDays } from "./logic";

export const manifest = { id: "finance", name: "Finance Bridge", version: "1.0.0", coreApi: "^1", schema: "mod_finance" };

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

  router.get("/voyages/:id/pnl", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "finance.read")) return;
    const data = await c.withTenant(user.tenantId, async (cl) => {
      const voyage = (await cl.query("select planned_start, planned_end from mod_voyage.voyage where id = $1", [req.params.id])).rows[0];
      if (!voyage) return null;
      const charters = (await cl.query("select kind, rate, currency, fx_rate, voyage_id from mod_charter.charter_party where voyage_id = $1 and status <> 'cancelled'", [req.params.id])).rows;
      const costs = (await cl.query("select category, amount, currency, fx_rate from mod_finance.voyage_cost where voyage_id = $1 and status = 'approved'", [req.params.id])).rows;
      const terms = (await cl.query("select quantity, freight_basis, freight_rate, fx_rate, commission_pct from mod_voyage.voyage_terms where voyage_id = $1", [req.params.id])).rows[0];
      return { voyage, charters, costs, terms };
    });
    if (!data) return fail(res, 404, "voyage not found");
    const asDay = (v: any) => (v ? (v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10)) : null);
    const days = voyageDays(asDay(data.voyage.planned_start), asDay(data.voyage.planned_end));
    let revenue = data.charters.reduce((acc: number, cp: any) => {
      const base = Number(cp.rate) * (cp.kind === "time" && days ? days : 1);
      return acc + toBase(base, Number(cp.fx_rate ?? 1));
    }, 0);
    // Если чартер-партии нет, доход берём из коммерческих условий рейса.
    if (data.charters.length === 0 && data.terms) {
      const gross = data.terms.freight_basis === "per_unit"
        ? Number(data.terms.quantity ?? 0) * Number(data.terms.freight_rate)
        : Number(data.terms.freight_rate);
      const net = gross * (1 - Number(data.terms.commission_pct ?? 0) / 100);
      revenue = toBase(net, Number(data.terms.fx_rate ?? 1));
    }
    const byCategory: Record<string, number> = {};
    const costsTotal = data.costs.reduce((acc: number, x: any) => {
      const v = toBase(Number(x.amount), Number(x.fx_rate ?? 1));
      byCategory[x.category] = Math.round(((byCategory[x.category] ?? 0) + v) * 100) / 100;
      return acc + v;
    }, 0);
    res.json({ voyageId: req.params.id, days, revenue: Math.round(revenue * 100) / 100, costs: Math.round(costsTotal * 100) / 100, byCategory, margin: margin(revenue, costsTotal), tce: tce(revenue, costsTotal, days) });
  }));

  router.get("/voyages/:id/variance", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "finance.read")) return;
    const threshold = Number(req.query.threshold ?? 10);
    const rows = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "select category, sum(case when is_planned then amount * fx_rate else 0 end) as planned, sum(case when not is_planned and status = 'approved' then amount * fx_rate else 0 end) as actual from mod_finance.voyage_cost where voyage_id = $1 group by category order by category",
      [req.params.id]
    )).rows);
    if (rows.length === 0) {
      const exists = await c.withTenant(user.tenantId, async (cl) => (await cl.query("select id from mod_voyage.voyage where id = $1", [req.params.id])).rowCount);
      if (!exists) return fail(res, 404, "voyage not found");
    }
    const result = costVariance(rows.map((r: any) => ({ category: String(r.category), planned: Number(r.planned), actual: Number(r.actual) })), threshold);
    res.json({ voyageId: req.params.id, thresholdPct: threshold, ...result });
  }));

  router.get("/costs", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "finance.read")) return;
    const rows = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "select id, voyage_id, category, amount, currency, fx_rate, note, status, created_at from mod_finance.voyage_cost where ($1::uuid is null or voyage_id = $1) order by created_at desc limit 200",
      [req.query.voyageId ?? null]
    )).rows);
    res.json({ items: rows });
  }));

  router.post("/costs", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "finance.write")) return;
    const b = req.body ?? {};
    const errors = validateCost(b);
    if (!b.voyageId) errors.push("voyageId is required");
    if (errors.length) return fail(res, 400, errors.join("; "));
    const row = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "insert into mod_finance.voyage_cost (tenant_id, voyage_id, category, amount, currency, fx_rate, note) values ($1,$2,$3,$4,$5,$6,$7) returning id, status",
      [user.tenantId, b.voyageId, b.category, b.amount, b.currency, b.fxRate ?? 1, b.note ?? null]
    )).rows[0]);
    res.status(201).json(row);
  }));

  router.post("/costs/:id/approve", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "finance.approve")) return;
    const changed = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "update mod_finance.voyage_cost set status = 'approved' where id = $1 and status = 'draft' returning id", [req.params.id]
    )).rowCount);
    if (!changed) return fail(res, 409, "cost is not in draft");
    await c.audit.append({ tenantId: user.tenantId, actorEmail: user.email, action: "cost.approved", entityType: "voyage_cost", entityId: req.params.id });
    res.json({ ok: true, status: "approved" });
  }));

  router.get("/invoices", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "finance.read")) return;
    const rows = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "select i.id, i.number, i.direction, i.amount, i.currency, i.fx_rate, i.status, i.due_date, coalesce(sum(p.amount), 0) as paid from mod_finance.invoice i left join mod_finance.payment p on p.invoice_id = i.id where ($1::uuid is null or i.voyage_id = $1) group by i.id order by i.created_at desc limit 200",
      [req.query.voyageId ?? null]
    )).rows);
    res.json({ items: rows.map((r: any) => ({ ...r, outstanding: outstanding(Number(r.amount), Number(r.paid)) })) });
  }));

  router.post("/invoices", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "finance.write")) return;
    const b = req.body ?? {};
    if (!b.direction || !b.number || !b.amount || !b.currency) return fail(res, 400, "direction, number, amount and currency are required");
    if (b.direction !== "AP" && b.direction !== "AR") return fail(res, 400, "direction must be AP or AR");
    const row = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "insert into mod_finance.invoice (tenant_id, voyage_id, counterparty_id, direction, number, amount, currency, fx_rate, issued_on, due_date, status) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'issued') returning id, status",
      [user.tenantId, b.voyageId ?? null, b.counterpartyId ?? null, b.direction, b.number, b.amount, b.currency, b.fxRate ?? 1, b.issuedOn ?? null, b.dueDate ?? null]
    )).rows[0]);
    res.status(201).json(row);
  }));

  router.post("/invoices/:id/pay", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "finance.write")) return;
    const amount = Number(req.body?.amount ?? 0);
    if (!amount || amount <= 0) return fail(res, 400, "amount must be positive");
    const inv = await c.withTenant(user.tenantId, async (cl) => (await cl.query("select amount, status from mod_finance.invoice where id = $1", [req.params.id])).rows[0]);
    if (!inv) return fail(res, 404, "invoice not found");
    if (inv.status === "void") return fail(res, 409, "invoice is void");
    await c.withTenant(user.tenantId, async (cl) => {
      await cl.query("insert into mod_finance.payment (tenant_id, invoice_id, amount, reference) values ($1,$2,$3,$4)", [user.tenantId, req.params.id, amount, req.body?.reference ?? null]);
      await cl.query("update mod_finance.invoice set status = 'paid', paid_at = now() where id = $1 and $2 >= amount", [req.params.id, amount]);
    });
    await c.audit.append({ tenantId: user.tenantId, actorEmail: user.email, action: "invoice.paid", entityType: "invoice", entityId: req.params.id, payload: { amount } });
    res.json({ ok: true });
  }));

  router.get("/summary", wrap(async (_req, res, c, user) => {
    if (!allow(res, user, "finance.read")) return;
    const rows = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "select i.direction, sum(i.amount - coalesce((select sum(p.amount) from mod_finance.payment p where p.invoice_id = i.id), 0)) as open from mod_finance.invoice i where i.status <> 'void' group by i.direction"
    )).rows);
    const ar = rows.find((r: any) => r.direction === "AR");
    const ap = rows.find((r: any) => r.direction === "AP");
    res.json({ receivable: Math.round(Number(ar?.open ?? 0) * 100) / 100, payable: Math.round(Number(ap?.open ?? 0) * 100) / 100 });
  }));
}
