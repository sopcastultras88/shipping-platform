import { BadRequestException, Injectable } from "@nestjs/common";
import { withTenant } from "../db";
import { AuditService } from "../audit.service";

export interface SyncOperation {
  operationId: string;
  entity: "noon_report" | "defect";
  action: "create" | "update";
  id?: string;
  baseVersion?: number;
  payload: Record<string, unknown>;
}

export interface SyncResult {
  operationId: string;
  status: "applied" | "duplicate" | "conflict" | "rejected" | "not_found";
  id?: string;
  version?: number;
  current?: Record<string, unknown>;
  reason?: string;
}

const TABLES: Record<string, string> = {
  noon_report: "mod_voyage.noon_report",
  defect: "mod_voyage.defect"
};

@Injectable()
export class SyncService {
  constructor(private readonly audit: AuditService) {}

  async push(tenantId: string, actor: string, operations: SyncOperation[]): Promise<SyncResult[]> {
    if (!Array.isArray(operations) || operations.length === 0) throw new BadRequestException("operations are required");
    if (operations.length > 100) throw new BadRequestException("at most 100 operations per batch");
    const results: SyncResult[] = [];
    for (const op of operations) results.push(await this.apply(tenantId, op));
    const applied = results.filter((r) => r.status === "applied").length;
    await this.audit.append({ tenantId, actorEmail: actor, action: "sync.push", entityType: "sync", payload: { total: results.length, applied } });
    return results;
  }

  private async apply(tenantId: string, op: SyncOperation): Promise<SyncResult> {
    const table = TABLES[op.entity];
    if (!table) return { operationId: op.operationId, status: "rejected", reason: "unknown entity" };
    if (!op.operationId) return { operationId: "", status: "rejected", reason: "operationId is required" };

    return withTenant(tenantId, async (client) => {
      const dup = await client.query("select id from " + table + " where operation_id = $1", [op.operationId]);
      if ((dup.rowCount ?? 0) > 0) return { operationId: op.operationId, status: "duplicate", id: dup.rows[0].id };

      if (op.entity === "defect") {
        if (op.action !== "create") return { operationId: op.operationId, status: "rejected", reason: "defects are append-only" };
        const p = op.payload as Record<string, string>;
        if (!p.description || !p.vesselId || !p.severity) return { operationId: op.operationId, status: "rejected", reason: "description, vesselId and severity are required" };
        const row = await client.query(
          "insert into mod_voyage.defect (tenant_id, voyage_id, vessel_id, description, severity, operation_id) values ($1,$2,$3,$4,$5,$6) returning id, version",
          [tenantId, p.voyageId ?? null, p.vesselId, p.description, p.severity, op.operationId]
        );
        return { operationId: op.operationId, status: "applied", id: row.rows[0].id, version: row.rows[0].version };
      }

      const p = op.payload as Record<string, unknown>;
      if (op.action === "create") {
        if (!p.reportedAt) return { operationId: op.operationId, status: "rejected", reason: "reportedAt is required" };
        const row = await client.query(
          "insert into mod_voyage.noon_report (tenant_id, voyage_id, reported_at, position_lat, position_lon, speed_kn, distance_nm, rob_mt, consumption_mt, weather, operation_id) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning id, version",
          [tenantId, p.voyageId ?? null, p.reportedAt, p.lat ?? null, p.lon ?? null, p.speedKn ?? null, p.distanceNm ?? null, p.robMt ?? null, p.consumptionMt ?? null, p.weather ?? null, op.operationId]
        );
        return { operationId: op.operationId, status: "applied", id: row.rows[0].id, version: row.rows[0].version };
      }

      if (!op.id) return { operationId: op.operationId, status: "rejected", reason: "id is required for update" };
      const current = await client.query("select * from mod_voyage.noon_report where id = $1", [op.id]);
      if ((current.rowCount ?? 0) === 0) return { operationId: op.operationId, status: "not_found" };
      const row = current.rows[0];
      const baseVersion = op.baseVersion ?? 0;
      if (Number(row.version) !== Number(baseVersion)) {
        return { operationId: op.operationId, status: "conflict", id: row.id, current: row };
      }
      const updated = await client.query(
        "update mod_voyage.noon_report set position_lat = coalesce($2, position_lat), position_lon = coalesce($3, position_lon), speed_kn = coalesce($4, speed_kn), distance_nm = coalesce($5, distance_nm), rob_mt = coalesce($6, rob_mt), consumption_mt = coalesce($7, consumption_mt), weather = coalesce($8, weather), version = version + 1, updated_at = now(), operation_id = $9 where id = $1 returning id, version",
        [op.id, p.lat ?? null, p.lon ?? null, p.speedKn ?? null, p.distanceNm ?? null, p.robMt ?? null, p.consumptionMt ?? null, p.weather ?? null, op.operationId]
      );
      return { operationId: op.operationId, status: "applied", id: updated.rows[0].id, version: updated.rows[0].version };
    });
  }

  async pull(tenantId: string, since: string | undefined, limit: number) {
    const sinceTs = since && !Number.isNaN(Date.parse(since)) ? since : "1970-01-01T00:00:00Z";
    const cap = Math.min(Math.max(limit, 1), 500);
    return withTenant(tenantId, async (client) => {
      const reports = await client.query(
        "select id, voyage_id, reported_at, position_lat, position_lon, speed_kn, distance_nm, rob_mt, consumption_mt, weather, version, updated_at from mod_voyage.noon_report where updated_at > $1 order by updated_at limit $2",
        [sinceTs, cap]
      );
      const defects = await client.query(
        "select id, voyage_id, vessel_id, description, severity, status, version, updated_at from mod_voyage.defect where updated_at > $1 order by updated_at limit $2",
        [sinceTs, cap]
      );
      const items = [
        ...reports.rows.map((r) => ({ entity: "noon_report", ...r })),
        ...defects.rows.map((r) => ({ entity: "defect", ...r }))
      ].sort((a, b) => String(a.updated_at).localeCompare(String(b.updated_at)));
      const cursor = items.length > 0 ? items[items.length - 1].updated_at : sinceTs;
      return { items, cursor, hasMore: items.length === cap };
    });
  }
}