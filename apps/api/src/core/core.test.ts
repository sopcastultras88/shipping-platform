import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { adminPool, withTenant } from "./db";
import { AuditService } from "./audit.service";
import { AuthService } from "./auth.service";

const TENANT_A = "11111111-1111-1111-1111-111111111111";
const TENANT_B = "99999999-9999-9999-9999-999999999999";
const USER_B = "99999999-9999-9999-9999-999999999901";
const enabled = Boolean(process.env.DATABASE_URL && process.env.APP_DATABASE_URL);

describe.skipIf(!enabled)("core: изоляция арендаторов и аудит", () => {
  beforeAll(async () => {
    await adminPool.query("insert into core.tenant (id, code, name) values ($1,'other','Other Shipping') on conflict (code) do nothing", [TENANT_B]);
    await adminPool.query("insert into core.app_user (id, tenant_id, email, full_name) values ($1,$2,'user@other.shipping','Пользователь B') on conflict do nothing", [USER_B, TENANT_B]);
  });

  afterAll(async () => {
    await adminPool.query("delete from core.tenant where id = $1", [TENANT_B]);
    await adminPool.end();
  });

  it("тенант A видит только своих пользователей", async () => {
    const rows = await withTenant(TENANT_A, async (c) => (await c.query("select email from core.app_user")).rows);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.some((r) => r.email === "user@other.shipping")).toBe(false);
  });

  it("тенант B видит только своего пользователя", async () => {
    const rows = await withTenant(TENANT_B, async (c) => (await c.query("select email from core.app_user")).rows);
    expect(rows.map((r) => r.email)).toEqual(["user@other.shipping"]);
  });

  it("вставка с чужим tenant_id отклоняется политикой", async () => {
    await expect(
      withTenant(TENANT_A, async (c) => c.query("insert into core.app_user (id, tenant_id, email, full_name) values (gen_random_uuid(), $1, 'x@y.z', 'X')", [TENANT_B]))
    ).rejects.toThrow(/row-level security|violates/);
  });

  it("журнал аудита связан хешами", async () => {
    const audit = new AuditService();
    const first = await audit.append({ tenantId: TENANT_A, actorEmail: "admin@demo.shipping", action: "test.first", entityType: "test" });
    const second = await audit.append({ tenantId: TENANT_A, actorEmail: "admin@demo.shipping", action: "test.second", entityType: "test" });
    expect(second.hash).not.toBe(first.hash);
    // Цепочка проверяется относительно фактически предыдущей записи:
    // параллельные тесты могут вставлять свои события между нашими.
    const row = await withTenant(TENANT_A, async (c) => (await c.query(
      "select prev_hash, (select hash from core.audit_event where id < $1 order by id desc limit 1) as expected from core.audit_event where id = $2",
      [second.id, second.id]
    )).rows[0]);
    expect(row.prev_hash).toBe(row.expected);
  });

  it("роль администратора получает право чтения аудита", async () => {
    const user = await new AuthService().resolve("demo", "admin@demo.shipping");
    expect(user.roles).toContain("admin");
    expect(user.permissions).toContain("core.audit.read");
  });

  it("пользователь без права не получает core.audit.read", async () => {
    const user = await new AuthService().resolve("demo", "captain@demo.shipping");
    expect(user.permissions).not.toContain("core.audit.read");
  });
});