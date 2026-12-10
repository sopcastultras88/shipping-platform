import { Injectable, Logger, type INestApplication } from "@nestjs/common";
import { readdir, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { Router, json, type NextFunction, type Request, type Response } from "express";
import { adminPool, appPool, withTenant } from "../db";
import { AuditService } from "../audit.service";
import { storageFromEnv } from "../storage/storage";
import { AuthService } from "../auth.service";
import { ModuleRegistryService } from "./registry.service";
import { validateManifest, type ModuleDefinition } from "./manifest";

const requireCjs = createRequire(__filename);

@Injectable()
export class ModuleLoaderService {
  private readonly logger = new Logger(ModuleLoaderService.name);
  private readonly tenants = new Map<string, string>();

  constructor(
    private readonly registry: ModuleRegistryService,
    private readonly audit: AuditService,
    private readonly auth: AuthService
  ) {}

  private modulesDir(): string {
    return process.env.MODULES_DIR ?? path.resolve(__dirname, "..", "..", "modules");
  }

  private async tenantId(code: string): Promise<string | null> {
    const cached = this.tenants.get(code);
    if (cached) return cached;
    const res = await adminPool.query("select id from core.tenant where code = $1", [code]);
    if (res.rowCount === 0) return null;
    this.tenants.set(code, res.rows[0].id);
    return res.rows[0].id;
  }

  async mount(app: INestApplication): Promise<void> {
    const dir = this.modulesDir();
    let entries: string[] = [];
    try {
      entries = await readdir(dir);
    } catch {
      this.logger.warn("module directory not found: " + dir);
      return;
    }

    for (const entry of entries) {
      const moduleDir = path.join(dir, entry);
      let raw: unknown;
      try {
        raw = JSON.parse(await readFile(path.join(moduleDir, "module.json"), "utf8"));
      } catch {
        continue;
      }
      const manifest = validateManifest(raw, entry);
      await this.registry.registerCatalog(manifest);

      const definition = requireCjs(path.join(moduleDir, "index.js")) as ModuleDefinition;
      const router = Router();
      const ctx = {
        withTenant,
        query: (sql: string, params?: unknown[]) => appPool.query(sql, params as never),
        audit: this.audit,
        storage: storageFromEnv(),
        resolveUser: (tenantCode: string, email: string) => this.auth.resolve(tenantCode, email)
      };
      definition.register(router, ctx as never);

      const moduleId = manifest.id;
      app.use("/api/modules/" + moduleId, json({ limit: "8mb" }));
      app.use("/api/modules/" + moduleId, async (req: Request, res: Response, next: NextFunction) => {
        try {
          const code = String(req.headers["x-tenant-code"] ?? "demo");
          const tenantId = await this.tenantId(code);
          if (!tenantId || !(await this.registry.isActive(tenantId, moduleId))) {
            res.status(403).json({ error: "module is not active for this tenant" });
            return;
          }
          (req.headers as Record<string, string>)["x-tenant-id"] = tenantId;
          next();
        } catch (err) {
          next(err);
        }
      });
      app.use("/api/modules/" + moduleId, router);
      this.logger.log("module mounted: " + moduleId + " " + manifest.version);
    }
  }
}