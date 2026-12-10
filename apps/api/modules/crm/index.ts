import type { NextFunction, Request, Response, Router } from "express";
import { canTransition, contractActive, quoteExpired, validateContract } from "./logic";

export const manifest = { id: "crm", name: "CRM", version: "1.0.0", coreApi: "^1", schema: "mod_crm" };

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
    if (!allow(res, user, "crm.read")) return;
    const data = await c.withTenant(user.tenantId, async (cl) => {
      const contracts = (await cl.query("select valid_from, valid_to, status from mod_crm.contract")).rows;
      const quotes = (await cl.query("select status, valid_until from mod_crm.quote")).rows;
      return { contracts, quotes };
    });
    const active = data.contracts.filter((x: any) => x.status === "active" && contractActive(x.valid_from, x.valid_to));
    const expiring = active.filter((x: any) => x.valid_to && (Date.parse(String(x.valid_to).slice(0, 10)) - Date.now()) / 86400000 <= 30);
    res.json({
      activeContracts: active.length,
      expiringContracts: expiring.length,
      openQuotes: data.quotes.filter((q: any) => q.status === "draft" || q.status === "sent").length,
      expiredQuotes: data.quotes.filter((q: any) => q.status === "sent" && quoteExpired(q.valid_until)).length
    });
  }));

  router.get("/contracts", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "crm.read")) return;
    const rows = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "select ct.id, ct.number, ct.kind, ct.valid_from, ct.valid_to, ct.currency, ct.rate, ct.status, cp.name as counterparty from mod_crm.contract ct join core.counterparty cp on cp.id = ct.counterparty_id where ($1::uuid is null or ct.counterparty_id = $1) order by ct.created_at desc limit 200",
      [req.query.counterpartyId ?? null]
    )).rows);
    res.json({ items: rows.map((r: any) => ({ ...r, active: r.status === "active" && contractActive(r.valid_from, r.valid_to) })) });
  }));

  router.post("/contracts", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "crm.write")) return;
    const b = req.body ?? {};
    const errors = validateContract(b);
    if (!b.counterpartyId || !b.currency) errors.push("counterpartyId and currency are required");
    if (errors.length) return fail(res, 400, errors.join("; "));
    let row: any;
    try {
      row = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
        "insert into mod_crm.contract (tenant_id, counterparty_id, number, kind, valid_from, valid_to, currency, rate) values ($1,$2,$3,$4,$5,$6,$7,$8) returning id, number, status",
        [user.tenantId, b.counterpartyId, b.number, b.kind, b.validFrom, b.validTo ?? null, b.currency, b.rate ?? null]
      )).rows[0]);
    } catch (e: any) {
      if (e?.code === "23505") return fail(res, 409, "contract number already exists");
      throw e;
    }
    await c.audit.append({ tenantId: user.tenantId, actorEmail: user.email, action: "contract.signed", entityType: "contract", entityId: row.id, payload: { number: b.number } });
    res.status(201).json(row);
  }));

  router.post("/contracts/:id/terminate", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "crm.approve")) return;
    const changed = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "update mod_crm.contract set status = 'terminated' where id = $1 and status = 'active' returning id", [req.params.id]
    )).rowCount);
    if (!changed) return fail(res, 409, "contract is not active");
    await c.audit.append({ tenantId: user.tenantId, actorEmail: user.email, action: "contract.terminated", entityType: "contract", entityId: req.params.id });
    res.json({ ok: true, status: "terminated" });
  }));

  router.get("/quotes", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "crm.read")) return;
    const rows = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "select q.id, q.description, q.amount, q.currency, q.valid_until, q.status, cp.name as counterparty from mod_crm.quote q join core.counterparty cp on cp.id = q.counterparty_id where ($1::uuid is null or q.counterparty_id = $1) order by q.created_at desc limit 200",
      [req.query.counterpartyId ?? null]
    )).rows);
    res.json({ items: rows.map((r: any) => ({ ...r, expired: r.status === "sent" && quoteExpired(r.valid_until) })) });
  }));

  router.post("/quotes", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "crm.write")) return;
    const b = req.body ?? {};
    if (!b.counterpartyId || !b.description || !b.amount || !b.currency) return fail(res, 400, "counterpartyId, description, amount and currency are required");
    const row = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "insert into mod_crm.quote (tenant_id, counterparty_id, description, amount, currency, valid_until) values ($1,$2,$3,$4,$5,$6) returning id, status",
      [user.tenantId, b.counterpartyId, b.description, b.amount, b.currency, b.validUntil ?? null]
    )).rows[0]);
    res.status(201).json(row);
  }));

  router.post("/quotes/:id/status", wrap(async (req, res, c, user) => {
    const target = String(req.body?.status ?? "");
    const need = target === "accepted" ? "crm.approve" : "crm.write";
    if (!allow(res, user, need)) return;
    const cur = await c.withTenant(user.tenantId, async (cl) => (await cl.query("select status from mod_crm.quote where id = $1", [req.params.id])).rows[0]);
    if (!cur) return fail(res, 404, "quote not found");
    if (!canTransition(cur.status, target as any)) return fail(res, 409, "transition " + cur.status + " -> " + target + " is not allowed");
    await c.withTenant(user.tenantId, async (cl) => cl.query("update mod_crm.quote set status = $1 where id = $2", [target, req.params.id]));
    await c.audit.append({ tenantId: user.tenantId, actorEmail: user.email, action: "quote." + target, entityType: "quote", entityId: req.params.id });
    res.json({ ok: true, status: target });
  }));

  router.get("/clients/:id", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "crm.read")) return;
    const data = await c.withTenant(user.tenantId, async (cl) => {
      const client = (await cl.query("select id, name, kind, country, tax_id from core.counterparty where id = $1", [req.params.id])).rows[0];
      if (!client) return null;
      const contracts = (await cl.query("select id, number, kind, valid_from, valid_to, status from mod_crm.contract where counterparty_id = $1 order by valid_from desc", [req.params.id])).rows;
      const quotes = (await cl.query("select id, description, amount, currency, status, valid_until from mod_crm.quote where counterparty_id = $1 order by created_at desc", [req.params.id])).rows;
      const contacts = (await cl.query("select id, full_name, role, email, phone from mod_crm.contact where counterparty_id = $1", [req.params.id])).rows;
      return { client, contracts, quotes, contacts };
    });
    if (!data) return fail(res, 404, "client not found");
    res.json(data);
  }));
}
