import { Injectable } from "@nestjs/common";
import { createHash } from "node:crypto";
import { withTenant } from "./db";

export interface AuditInput {
  tenantId: string;
  actorEmail: string;
  action: string;
  entityType: string;
  entityId?: string | null;
  payload?: Record<string, unknown>;
}

function canonical(value: Record<string, unknown>): string {
  return Object.keys(value).sort().map((k) => k + "=" + JSON.stringify(value[k])).join("&");
}

@Injectable()
export class AuditService {
  async append(input: AuditInput): Promise<{ id: string; hash: string }> {
    return withTenant(input.tenantId, async (client) => {
      // Цепочка должна оставаться линейной при параллельных записях:
      // блокировка по тенанту сериализует вычисление предыдущего хеша.
      await client.query("select pg_advisory_xact_lock(hashtext($1))", [input.tenantId]);
      const prev = await client.query("select hash from core.audit_event order by id desc limit 1");
      const prevHash: string | null = prev.rows[0]?.hash ?? null;
      const payload = input.payload ?? {};
      const body = [prevHash ?? "", input.tenantId, input.actorEmail, input.action, input.entityType, input.entityId ?? "", canonical(payload)].join("|");
      const hash = createHash("sha256").update(body).digest("hex");
      const inserted = await client.query(
        "insert into core.audit_event (tenant_id, actor_email, action, entity_type, entity_id, payload, prev_hash, hash) values ($1,$2,$3,$4,$5,$6,$7,$8) returning id",
        [input.tenantId, input.actorEmail, input.action, input.entityType, input.entityId ?? null, payload, prevHash, hash]
      );
      return { id: String(inserted.rows[0].id), hash };
    });
  }

  async list(tenantId: string, limit: number): Promise<unknown[]> {
    return withTenant(tenantId, async (client) => {
      const res = await client.query(
        "select id, actor_email, action, entity_type, entity_id, created_at, prev_hash, hash from core.audit_event order by id desc limit $1",
        [Math.min(Math.max(limit, 1), 200)]
      );
      return res.rows;
    });
  }
}