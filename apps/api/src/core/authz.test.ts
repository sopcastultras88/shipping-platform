import { describe, expect, it } from "vitest";
import { AuthService } from "./auth.service";

const enabled = Boolean(process.env.DATABASE_URL && process.env.APP_DATABASE_URL);

describe.skipIf(!enabled)("матрица прав", () => {
  const auth = new AuthService();

  it("администратор имеет права на запись во все модули", async () => {
    const u = await auth.resolve("demo", "admin@demo.shipping");
    for (const p of ["voyage.write", "fuel.write", "analytics.read", "core.integration.write", "core.module.write"]) {
      expect(u.permissions).toContain(p);
    }
  });

  it("оператор рейсов пишет рейсы и суточный расход, но не интеграции", async () => {
    const u = await auth.resolve("demo", "ops@demo.shipping");
    expect(u.permissions).toContain("voyage.write");
    expect(u.permissions).toContain("fuel.read");
    // Суточный расход топлива вносит оператор; утверждение денег — не его право.
    expect(u.permissions).toContain("fuel.write");
    expect(u.permissions).not.toContain("finance.approve");
    expect(u.permissions).not.toContain("core.integration.write");
    expect(u.permissions).not.toContain("core.audit.read");
  });

  it("капитан только читает рейсы", async () => {
    const u = await auth.resolve("demo", "captain@demo.shipping");
    expect(u.permissions).toContain("voyage.read");
    expect(u.permissions).not.toContain("voyage.write");
    expect(u.permissions).not.toContain("fuel.write");
    expect(u.permissions).not.toContain("analytics.read");
    expect(u.permissions).not.toContain("core.module.write");
  });

  it("неизвестный пользователь не аутентифицируется", async () => {
    await expect(auth.resolve("demo", "nobody@demo.shipping")).rejects.toThrow();
  });

  it("чужой тенант не даёт доступа", async () => {
    await expect(auth.resolve("nope", "admin@demo.shipping")).rejects.toThrow();
  });
});