import { Injectable, BadRequestException, NotFoundException } from "@nestjs/common";
import { appPool, withTenant } from "../db";
import { AuditService } from "../audit.service";
import type { ModuleManifest } from "./manifest";

export interface ModuleRow {
  id: string;
  name: string;
  version: string;
  state: string | null;
}

@Injectable()
export class ModuleRegistryService {
  constructor(private readonly audit: AuditService) {}

  async registerCatalog(manifest: ModuleManifest): Promise<void> {
    await appPool.query(
      "insert into core.module (id, name, version, core_api, schema_name, manifest) values ($1,$2,$3,$4,$5,$6) on conflict (id) do update set name = excluded.name, version = excluded.version, core_api = excluded.core_api, schema_name = excluded.schema_name, manifest = excluded.manifest",
      [manifest.id, manifest.name, manifest.version, manifest.coreApi, manifest.schema, manifest]
    );
  }

  async list(tenantId: string): Promise<ModuleRow[]> {
    return withTenant(tenantId, async (c) => {
      const res = await c.query(
        "select m.id, m.name, m.version, i.state, i.activated_at from core.module m left join core.module_install i on i.module_id = m.id order by m.id"
      );
      return res.rows;
    });
  }

  async install(tenantId: string, moduleId: string, actor: string): Promise<void> {
    const mod = await appPool.query("select version from core.module where id = $1", [moduleId]);
    if (mod.rowCount === 0) throw new NotFoundException("module not found");
    await withTenant(tenantId, async (c) => {
      await c.query(
        "insert into core.module_install (tenant_id, module_id, version, state) values ($1,$2,$3,'installed') on conflict (tenant_id, module_id) do nothing",
        [tenantId, moduleId, mod.rows[0].version]
      );
    });
    await this.audit.append({ tenantId, actorEmail: actor, action: "module.install", entityType: "module", entityId: moduleId });
  }

  async setState(tenantId: string, moduleId: string, state: "active" | "disabled", actor: string): Promise<void> {
    const changed = await withTenant(tenantId, async (c) => {
      const res = await c.query(
        "update core.module_install set state = $1, activated_at = case when $1 = 'active' then now() else activated_at end where module_id = $2 returning module_id",
        [state, moduleId]
      );
      if (res.rowCount === 0) throw new BadRequestException("module is not installed for this tenant");
      return res.rowCount;
    });
    await this.audit.append({ tenantId, actorEmail: actor, action: "module." + state, entityType: "module", entityId: moduleId, payload: { changed } });
  }

  async isActive(tenantId: string, moduleId: string): Promise<boolean> {
    return withTenant(tenantId, async (c) => {
      const res = await c.query("select 1 from core.module_install where module_id = $1 and state = 'active'", [moduleId]);
      return (res.rowCount ?? 0) > 0;
    });
  }
}