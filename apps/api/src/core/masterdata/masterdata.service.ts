import { BadRequestException, Injectable } from "@nestjs/common";
import { appPool, withTenant } from "../db";
import { AuditService } from "../audit.service";

export interface VesselInput {
  name: string;
  imo: string;
  flagCountry: string;
  vesselType: "bulk" | "tanker" | "container" | "general" | "river";
  classSociety?: string;
  grossTonnage?: number;
  deadweight?: number;
  yearBuilt?: number;
}

export function validateImo(imo: string): void {
  if (!/^\d{7}$/.test(imo)) throw new BadRequestException("IMO must be 7 digits");
  const d = imo.split("").map(Number);
  const sum = d.slice(0, 6).reduce((acc, digit, i) => acc + digit * (7 - i), 0);
  if (sum % 10 !== d[6]) throw new BadRequestException("IMO checksum mismatch");
}

@Injectable()
export class MasterDataService {
  constructor(private readonly audit: AuditService) {}

  async vessels(tenantId: string) {
    return withTenant(tenantId, async (c) => (await c.query(
      "select id, name, imo, flag_country, class_society, vessel_type, gross_tonnage, deadweight, year_built, status from core.vessel order by name"
    )).rows);
  }

  async createVessel(tenantId: string, actor: string, input: VesselInput) {
    validateImo(input.imo);
    if (!input.name?.trim()) throw new BadRequestException("name is required");
    const row = await withTenant(tenantId, async (c) => (await c.query(
      "insert into core.vessel (tenant_id, name, imo, flag_country, class_society, vessel_type, gross_tonnage, deadweight, year_built) values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id",
      [tenantId, input.name.trim(), input.imo, input.flagCountry, input.classSociety ?? null, input.vesselType, input.grossTonnage ?? null, input.deadweight ?? null, input.yearBuilt ?? null]
    )).rows[0]);
    await this.audit.append({ tenantId, actorEmail: actor, action: "vessel.create", entityType: "vessel", entityId: row.id, payload: { imo: input.imo } });
    return row;
  }

  async ports() {
    return (await appPool.query("select id, locode, name, country, lat, lon from core.port order by name")).rows;
  }

  async counterparties(tenantId: string) {
    return withTenant(tenantId, async (c) => (await c.query(
      "select id, name, kind, country, tax_id from core.counterparty order by name"
    )).rows);
  }

  async units() {
    return (await appPool.query("select code, name, dimension, factor_to_base from core.unit order by dimension, code")).rows;
  }

  async currencies() {
    return (await appPool.query("select code, name, minor_units from core.currency order by code")).rows;
  }

  async convert(from: string, to: string, value: number): Promise<{ from: string; to: string; value: number; result: number }> {
    if (!Number.isFinite(value)) throw new BadRequestException("value must be a number");
    const res = await appPool.query("select code, dimension, factor_to_base from core.unit where code = any($1)", [[from, to]]);
    if (res.rowCount !== 2) throw new BadRequestException("unknown unit");
    const a = res.rows.find((r) => r.code === from)!;
    const b = res.rows.find((r) => r.code === to)!;
    if (a.dimension !== b.dimension) throw new BadRequestException("incompatible dimensions: " + a.dimension + " vs " + b.dimension);
    const result = (value * Number(a.factor_to_base)) / Number(b.factor_to_base);
    return { from, to, value, result: Math.round(result * 1e6) / 1e6 };
  }
}