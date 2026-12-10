import { afterAll, describe, expect, it } from "vitest";
import { adminPool, withTenant } from "../db";
import { MasterDataService, validateImo } from "./masterdata.service";
import { AuditService } from "../audit.service";

const TENANT = "11111111-1111-1111-1111-111111111111";
const OTHER = "99999999-9999-9999-9999-999999999998";
const enabled = Boolean(process.env.DATABASE_URL && process.env.APP_DATABASE_URL);

describe("проверка IMO", () => {
  it("принимает корректный номер", () => {
    expect(() => validateImo("9700005")).not.toThrow();
  });

  it("отклоняет неверную контрольную цифру", () => {
    expect(() => validateImo("9700001")).toThrow(/checksum/);
  });

  it("отклоняет нецифровой номер", () => {
    expect(() => validateImo("ABC1234")).toThrow(/7 digits/);
  });
});

describe.skipIf(!enabled)("мастер-данные: изоляция и пересчёт", () => {
  const service = new MasterDataService(new AuditService());

  afterAll(async () => {
    await adminPool.query("delete from core.tenant where id = $1", [OTHER]);
    await adminPool.end();
  });

  it("тенант видит только свои суда", async () => {
    await adminPool.query("insert into core.tenant (id, code, name) values ($1,'other2','Other 2') on conflict (code) do nothing", [OTHER]);
    const mine = await service.vessels(TENANT);
    const theirs = await service.vessels(OTHER);
    expect(mine.length).toBeGreaterThanOrEqual(5);
    expect(theirs.length).toBe(0);
  });

  it("пересчёт тонн в килограммы точен", async () => {
    const res = await service.convert("MT", "KG", 2.5);
    expect(res.result).toBe(2500);
  });

  it("пересчёт между разными размерностями отклоняется", async () => {
    await expect(service.convert("MT", "M3", 1)).rejects.toThrow(/incompatible/);
  });

  it("баррель пересчитывается в литры", async () => {
    const res = await service.convert("BBL", "L", 1);
    expect(res.result).toBeCloseTo(158.987, 2);
  });
});