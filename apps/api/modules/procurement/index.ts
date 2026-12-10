import type { NextFunction, Request, Response, Router } from "express";
import { canApprove, canTransition, totalEstimate, validateLines, type LineInput } from "./logic";

export const manifest = { id: "procurement", name: "Procurement & Supply", version: "1.0.0", coreApi: "^1", schema: "mod_proc" };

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

  router.get("/requisitions", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "proc.read")) return;
    const rows = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "select r.id, r.number, r.status, r.requested_by, r.created_at, v.name as vessel, coalesce(sum(l.quantity * coalesce(l.est_price, 0)), 0) as estimate from mod_proc.requisition r join core.vessel v on v.id = r.vessel_id left join mod_proc.requisition_line l on l.requisition_id = r.id where ($1::text is null or r.status = $1) group by r.id, v.name order by r.created_at desc limit 200",
      [req.query.status ?? null]
    )).rows);
    res.json({ items: rows });
  }));

  router.post("/requisitions", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "proc.write")) return;
    const body = req.body ?? {};
    const lines: LineInput[] = body.lines ?? [];
    const errors = validateLines(lines);
    if (!body.vesselId) errors.push("vesselId is required");
    if (errors.length) return fail(res, 400, errors.join("; "));
    const created = await c.withTenant(user.tenantId, async (cl) => {
      const req_ = await cl.query(
        "insert into mod_proc.requisition (tenant_id, vessel_id, number, requested_by, operation_id) values ($1,$2,'REQ-' || to_char(now(),'YYMMDDHH24MISS') || '-' || substr(md5(random()::text),1,4),$3,$4) returning id, number, status",
        [user.tenantId, body.vesselId, user.email, body.operationId ?? null]
      );
      for (const l of lines) {
        await cl.query(
          "insert into mod_proc.requisition_line (tenant_id, requisition_id, description, quantity, unit_code, est_price) values ($1,$2,$3,$4,$5,$6)",
          [user.tenantId, req_.rows[0].id, l.description, l.quantity, l.unitCode, (l as any).estPrice ?? null]
        );
      }
      return req_.rows[0];
    });
    await c.audit.append({ tenantId: user.tenantId, actorEmail: user.email, action: "requisition.created", entityType: "requisition", entityId: created.id, payload: { number: created.number } });
    res.status(201).json({ ...created, estimate: totalEstimate(lines as any) });
  }));

  async function changeStatus(req: Request, res: Response, c: ModuleContext, user: any, target: string, extra?: (cl: any) => Promise<void>) {
    const current = await c.withTenant(user.tenantId, async (cl) => (await cl.query("select status, requested_by from mod_proc.requisition where id = $1", [req.params.id])).rows[0]);
    if (!current) return fail(res, 404, "requisition not found");
    if (!canTransition(current.status, target as any)) return fail(res, 409, "transition " + current.status + " -> " + target + " is not allowed");
    await c.withTenant(user.tenantId, async (cl) => {
      await cl.query("update mod_proc.requisition set status = $1, updated_at = now() where id = $2", [target, req.params.id]);
      if (extra) await extra(cl);
    });
    await c.audit.append({ tenantId: user.tenantId, actorEmail: user.email, action: "requisition." + target, entityType: "requisition", entityId: req.params.id, payload: { from: current.status } });
    res.json({ ok: true, status: target });
  }

  router.post("/requisitions/:id/submit", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "proc.write")) return;
    await changeStatus(req, res, c, user, "submitted");
  }));

  router.post("/requisitions/:id/approve", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "proc.approve")) return;
    const row = await c.withTenant(user.tenantId, async (cl) => (await cl.query("select requested_by from mod_proc.requisition where id = $1", [req.params.id])).rows[0]);
    if (!row) return fail(res, 404, "requisition not found");
    if (!canApprove(row.requested_by, user.email)) return fail(res, 409, "requester cannot approve own requisition");
    await changeStatus(req, res, c, user, "approved", async (cl) => {
      await cl.query("update mod_proc.requisition set approved_by = $1 where id = $2", [user.email, req.params.id]);
    });
  }));

  router.post("/requisitions/:id/reject", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "proc.approve")) return;
    const reason = String(req.body?.reason ?? "").trim();
    if (!reason) return fail(res, 400, "reason is required");
    await changeStatus(req, res, c, user, "rejected", async (cl) => {
      await cl.query("update mod_proc.requisition set reject_reason = $1 where id = $2", [reason, req.params.id]);
    });
  }));

  router.post("/requisitions/:id/order", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "proc.write")) return;
    const supplierId = req.body?.supplierId;
    if (!supplierId) return fail(res, 400, "supplierId is required");
    const supplier = await c.withTenant(user.tenantId, async (cl) => (await cl.query("select id from core.counterparty where id = $1 and kind = 'supplier'", [supplierId])).rows[0]);
    if (!supplier) return fail(res, 400, "supplier not found");
    await changeStatus(req, res, c, user, "ordered", async (cl) => {
      await cl.query(
        "insert into mod_proc.purchase_order (tenant_id, requisition_id, supplier_id, number) values ($1,$2,$3,'PO-' || to_char(now(),'YYMMDDHH24MISS') || '-' || substr(md5(random()::text),1,4))",
        [user.tenantId, req.params.id, supplierId]
      );
    });
  }));

  router.get("/purchase-orders", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "proc.read")) return;
    const rows = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "select po.id, po.number, po.status, r.number as requisition, cp.name as supplier from mod_proc.purchase_order po join mod_proc.requisition r on r.id = po.requisition_id join core.counterparty cp on cp.id = po.supplier_id order by po.created_at desc limit 200"
    )).rows);
    res.json({ items: rows });
  }));

  router.post("/purchase-orders/:id/receive", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "proc.write")) return;
    const po = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "select po.id, po.status, po.requisition_id, r.vessel_id from mod_proc.purchase_order po join mod_proc.requisition r on r.id = po.requisition_id where po.id = $1", [req.params.id]
    )).rows[0]);
    if (!po) return fail(res, 404, "purchase order not found");
    if (po.status !== "ordered") return fail(res, 409, "purchase order is not in ordered state");
    const receipt = await c.withTenant(user.tenantId, async (cl) => {
      const rc = await cl.query("insert into mod_proc.goods_receipt (tenant_id, purchase_order_id, note) values ($1,$2,$3) returning id", [user.tenantId, po.id, req.body?.note ?? null]);
      const lines = await cl.query("select description, quantity, unit_code from mod_proc.requisition_line where requisition_id = $1", [po.requisition_id]);
      for (const l of lines.rows) {
        const item = await cl.query(
          "insert into mod_proc.stock_item (tenant_id, vessel_id, description, unit_code, quantity) values ($1,$2,$3,$4,$5) on conflict (tenant_id, vessel_id, description, unit_code) do update set quantity = mod_proc.stock_item.quantity + excluded.quantity returning id",
          [user.tenantId, po.vessel_id, l.description, l.unit_code, l.quantity]
        );
        await cl.query(
          "insert into mod_proc.stock_move (tenant_id, stock_item_id, delta, reason, receipt_id) values ($1,$2,$3,'goods_receipt',$4)",
          [user.tenantId, item.rows[0].id, l.quantity, rc.rows[0].id]
        );
      }
      await cl.query("update mod_proc.purchase_order set status = 'received' where id = $1", [po.id]);
      await cl.query("update mod_proc.requisition set status = 'received', updated_at = now() where id = $1", [po.requisition_id]);
      return rc.rows[0];
    });
    await c.audit.append({ tenantId: user.tenantId, actorEmail: user.email, action: "order.received", entityType: "purchase_order", entityId: po.id, payload: { receipt: receipt.id } });
    res.status(201).json({ ok: true, receiptId: receipt.id });
  }));

  router.get("/stock", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "proc.read")) return;
    const rows = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "select id, vessel_id, description, unit_code, quantity from mod_proc.stock_item where ($1::uuid is null or vessel_id = $1) order by description",
      [req.query.vesselId ?? null]
    )).rows);
    res.json({ items: rows });
  }));
}
