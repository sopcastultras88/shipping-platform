import { afterAll, describe, expect, it } from "vitest";
import { adminPool } from "../db";
import { SyncService } from "./sync.service";
import { AuditService } from "../audit.service";

const TENANT = "11111111-1111-1111-1111-111111111111";
const enabled = Boolean(process.env.DATABASE_URL && process.env.APP_DATABASE_URL);

describe.skipIf(!enabled)("синхронизация борта", () => {
  const sync = new SyncService(new AuditService());

  afterAll(async () => {
    await adminPool.query("delete from mod_voyage.noon_report where operation_id::text like 'dddddddd-%'");
    await adminPool.query("delete from mod_voyage.defect where operation_id::text like 'eeeeeeee-%'");
    await adminPool.end();
  });

  it("создание отчёта применяется, повтор даёт duplicate", async () => {
    const opId = "dddddddd-0000-0000-0000-000000000001";
    const first = await sync.push(TENANT, "captain@demo.shipping", [{ operationId: opId, entity: "noon_report", action: "create", payload: { reportedAt: "2026-12-11T12:00:00Z", speedKn: 10 } }]);
    expect(first[0].status).toBe("applied");
    const second = await sync.push(TENANT, "captain@demo.shipping", [{ operationId: opId, entity: "noon_report", action: "create", payload: { reportedAt: "2026-12-11T12:00:00Z" } }]);
    expect(second[0].status).toBe("duplicate");
    expect(second[0].id).toBe(first[0].id);
  });

  it("правка с устаревшей версией даёт конфликт", async () => {
    const opId = "dddddddd-0000-0000-0000-000000000002";
    const created = await sync.push(TENANT, "captain@demo.shipping", [{ operationId: opId, entity: "noon_report", action: "create", payload: { reportedAt: "2026-12-11T12:00:00Z" } }]);
    const id = created[0].id!;
    const stale = await sync.push(TENANT, "captain@demo.shipping", [{ operationId: "dddddddd-0000-0000-0000-000000000003", entity: "noon_report", action: "update", id, baseVersion: 99, payload: { speedKn: 12 } }]);
    expect(stale[0].status).toBe("conflict");
    expect(stale[0].current).toBeTruthy();
  });

  it("правка с актуальной версией применяется и поднимает версию", async () => {
    const opId = "dddddddd-0000-0000-0000-000000000004";
    const created = await sync.push(TENANT, "captain@demo.shipping", [{ operationId: opId, entity: "noon_report", action: "create", payload: { reportedAt: "2026-12-11T12:00:00Z", speedKn: 10 } }]);
    const id = created[0].id!;
    const v1 = created[0].version!;
    const ok = await sync.push(TENANT, "captain@demo.shipping", [{ operationId: "dddddddd-0000-0000-0000-000000000005", entity: "noon_report", action: "update", id, baseVersion: v1, payload: { speedKn: 12.5 } }]);
    expect(ok[0].status).toBe("applied");
    expect(ok[0].version).toBe(v1 + 1);
  });

  it("дефект создаётся, но не редактируется", async () => {
    const vessel = await adminPool.query("select id from core.vessel limit 1");
    const created = await sync.push(TENANT, "captain@demo.shipping", [{ operationId: "eeeeeeee-0000-0000-0000-000000000001", entity: "defect", action: "create", payload: { description: "Течь в трюме", severity: "high", vesselId: vessel.rows[0].id } }]);
    expect(created[0].status).toBe("applied");
    const edit = await sync.push(TENANT, "captain@demo.shipping", [{ operationId: "eeeeeeee-0000-0000-0000-000000000002", entity: "defect", action: "update", id: created[0].id, payload: { description: "x" } }]);
    expect(edit[0].status).toBe("rejected");
  });

  it("дельта отдаёт изменения после курсора", async () => {
    const pulled = await sync.pull(TENANT, "1970-01-01T00:00:00Z", 100);
    expect(pulled.items.length).toBeGreaterThan(0);
    expect(pulled.cursor).toBeTruthy();
  });

  it("неизвестная сущность отклоняется", async () => {
    const res = await sync.push(TENANT, "captain@demo.shipping", [{ operationId: "ffffffff-0000-0000-0000-000000000001", entity: "unknown" as any, action: "create", payload: {} }]);
    expect(res[0].status).toBe("rejected");
  });
});