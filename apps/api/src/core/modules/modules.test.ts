import { afterAll, describe, expect, it } from "vitest";
import { adminPool } from "../db";
import { validateManifest } from "./manifest";
import { ModuleRegistryService } from "./registry.service";
import { AuditService } from "../audit.service";

const TENANT = "11111111-1111-1111-1111-111111111111";
const enabled = Boolean(process.env.DATABASE_URL && process.env.APP_DATABASE_URL);

describe("манифест модуля", () => {
  const base = { id: "demo", name: "Demo", version: "1.0.0", coreApi: "^1", schema: "mod_demo" };

  it("принимает корректный манифест", () => {
    expect(validateManifest(base, "demo").id).toBe("demo");
  });

  it("отклоняет несовместимую версию ядра", () => {
    expect(() => validateManifest({ ...base, coreApi: "^2" }, "demo")).toThrow(/coreApi/);
  });

  it("отклоняет схему без префикса mod_", () => {
    expect(() => validateManifest({ ...base, schema: "public" }, "demo")).toThrow(/schema/);
  });

  it("отклоняет несовпадение id с каталогом", () => {
    expect(() => validateManifest(base, "other")).toThrow(/id mismatch/);
  });
});

describe.skipIf(!enabled)("реестр модулей: установка на тенанта", () => {
  const registry = new ModuleRegistryService(new AuditService());

  afterAll(async () => {
    await adminPool.query("delete from core.module_install where module_id = 'test-module'");
    await adminPool.query("delete from core.module where id = 'test-module'");
    await adminPool.end();
  });

  it("модуль устанавливается, активируется и отключается", async () => {
    await registry.registerCatalog({ id: "test-module", name: "Test", version: "1.0.0", coreApi: "^1", schema: "mod_test" });
    expect(await registry.isActive(TENANT, "test-module")).toBe(false);
    await registry.install(TENANT, "test-module", "admin@demo.shipping");
    expect(await registry.isActive(TENANT, "test-module")).toBe(false);
    await registry.setState(TENANT, "test-module", "active", "admin@demo.shipping");
    expect(await registry.isActive(TENANT, "test-module")).toBe(true);
    await registry.setState(TENANT, "test-module", "disabled", "admin@demo.shipping");
    expect(await registry.isActive(TENANT, "test-module")).toBe(false);
  });

  it("неизвестный модуль не устанавливается", async () => {
    await expect(registry.install(TENANT, "missing-module", "admin@demo.shipping")).rejects.toThrow(/not found/);
  });
});