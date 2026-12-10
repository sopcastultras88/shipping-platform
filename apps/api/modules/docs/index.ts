import type { NextFunction, Request, Response, Router } from "express";
import { createHash } from "node:crypto";
import { expiryState, nextVersion, validateUpload } from "./logic";

export const manifest = { id: "docs", name: "Documents", version: "1.0.0", coreApi: "^1", schema: "mod_docs" };

export interface ModuleContext {
  withTenant: (tenantId: string, fn: (client: any) => Promise<any>) => Promise<any>;
  audit: { append: (input: any) => Promise<{ id: string; hash: string }> };
  storage: { put: (key: string, data: Buffer) => Promise<void>; get: (key: string) => Promise<Buffer>; exists: (key: string) => Promise<boolean> };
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

  router.get("/documents", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "docs.read")) return;
    const rows = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "select d.id, d.title, d.kind, d.entity_type, d.entity_id, d.expires_on, d.status, d.created_by, count(v.id)::int as versions from mod_docs.document d left join mod_docs.document_version v on v.document_id = d.id where ($1::text is null or d.entity_type = $1) group by d.id order by d.created_at desc limit 200",
      [req.query.entityType ?? null]
    )).rows);
    res.json({ items: rows.map((r: any) => ({ ...r, expiry: expiryState(r.expires_on) })) });
  }));

  router.post("/documents", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "docs.write")) return;
    const b = req.body ?? {};
    if (!b.title || !b.kind || !b.entityType) return fail(res, 400, "title, kind and entityType are required");
    const row = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "insert into mod_docs.document (tenant_id, title, kind, entity_type, entity_id, expires_on, created_by) values ($1,$2,$3,$4,$5,$6,$7) returning id, title, status",
      [user.tenantId, b.title, b.kind, b.entityType, b.entityId ?? null, b.expiresOn ?? null, user.email]
    )).rows[0]);
    res.status(201).json(row);
  }));

  router.get("/documents/:id", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "docs.read")) return;
    const data = await c.withTenant(user.tenantId, async (cl) => {
      const doc = (await cl.query("select * from mod_docs.document where id = $1", [req.params.id])).rows[0];
      if (!doc) return null;
      const versions = (await cl.query("select id, version, filename, content_type, size_bytes, sha256, uploaded_by, created_at from mod_docs.document_version where document_id = $1 order by version desc", [req.params.id])).rows;
      return { document: doc, versions };
    });
    if (!data) return fail(res, 404, "document not found");
    res.json({ ...data, expiry: expiryState(data.document.expires_on) });
  }));

  router.post("/documents/:id/versions", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "docs.write")) return;
    const b = req.body ?? {};
    if (!b.dataBase64) return fail(res, 400, "dataBase64 is required");
    let buffer: Buffer;
    try { buffer = Buffer.from(String(b.dataBase64), "base64"); } catch { return fail(res, 400, "invalid base64"); }
    const errors = validateUpload({ filename: b.filename, contentType: b.contentType, sizeBytes: buffer.length });
    if (errors.length) return fail(res, 400, errors.join("; "));
    const existing = await c.withTenant(user.tenantId, async (cl) => (await cl.query("select version from mod_docs.document_version where document_id = $1", [req.params.id])).rows);
    const version = nextVersion(existing.map((r: any) => Number(r.version)));
    const sha256 = createHash("sha256").update(buffer).digest("hex");
    const key = user.tenantId + "/docs/" + req.params.id + "/v" + version + "-" + String(b.filename).replace(/[^a-zA-Z0-9._-]/g, "_");
    await c.storage.put(key, buffer);
    const row = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "insert into mod_docs.document_version (tenant_id, document_id, version, filename, content_type, size_bytes, sha256, storage_key, uploaded_by) values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id, version, sha256",
      [user.tenantId, req.params.id, version, b.filename, b.contentType, buffer.length, sha256, key, user.email]
    )).rows[0]);
    await c.audit.append({ tenantId: user.tenantId, actorEmail: user.email, action: "document.uploaded", entityType: "document", entityId: req.params.id, payload: { version, sha256 } });
    res.status(201).json(row);
  }));

  router.get("/documents/:id/versions/:versionId", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "docs.read")) return;
    const v = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "select filename, content_type, storage_key, sha256 from mod_docs.document_version where id = $1 and document_id = $2",
      [req.params.versionId, req.params.id]
    )).rows[0]);
    if (!v) return fail(res, 404, "version not found");
    const data = await c.storage.get(v.storage_key);
    await c.audit.append({ tenantId: user.tenantId, actorEmail: user.email, action: "document.downloaded", entityType: "document", entityId: req.params.id, payload: { versionId: req.params.versionId } });
    res.setHeader("content-type", v.content_type);
    res.setHeader("content-disposition", "attachment; filename=" + v.filename);
    res.setHeader("x-checksum-sha256", v.sha256);
    res.send(data);
  }));

  router.post("/documents/:id/archive", wrap(async (req, res, c, user) => {
    if (!allow(res, user, "docs.approve")) return;
    const changed = await c.withTenant(user.tenantId, async (cl) => (await cl.query(
      "update mod_docs.document set status = 'archived' where id = $1 and status = 'active' returning id", [req.params.id]
    )).rowCount);
    if (!changed) return fail(res, 409, "document is not active");
    await c.audit.append({ tenantId: user.tenantId, actorEmail: user.email, action: "document.archived", entityType: "document", entityId: req.params.id });
    res.json({ ok: true, status: "archived" });
  }));
}
