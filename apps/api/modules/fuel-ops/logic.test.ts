import { describe, expect, it } from "vitest";
import { averagePerDay, bunkerBalance, totalsByFuel, validateConsumption } from "./logic";

describe("топливные расчёты", () => {
  it("суммирует расход по типам топлива", () => {
    const t = totalsByFuel([
      { day: "2026-12-01", fuel_type: "VLSFO", quantity_mt: 12.5 },
      { day: "2026-12-02", fuel_type: "VLSFO", quantity_mt: 13.5 },
      { day: "2026-12-02", fuel_type: "MGO", quantity_mt: 1.2 }
    ]);
    expect(t.VLSFO).toBe(26);
    expect(t.MGO).toBe(1.2);
  });

  it("средний расход в сутки учитывает уникальные дни", () => {
    const avg = averagePerDay([
      { day: "2026-12-01", fuel_type: "VLSFO", quantity_mt: 10 },
      { day: "2026-12-02", fuel_type: "VLSFO", quantity_mt: 20 }
    ]);
    expect(avg).toBe(15);
  });

  it("баланс бункеровки считает отклонение и процент", () => {
    const b = bunkerBalance(100, 95.5);
    expect(b.difference).toBe(-4.5);
    expect(b.fulfilled).toBe(95.5);
  });

  it("валидация отсекает неизвестное топливо", () => {
    expect(validateConsumption({ day: "2026-12-01", quantityMt: 5, fuelType: "LNG" })).toContain("unknown fuel type");
  });

  it("валидация отсекает отрицательный расход", () => {
    expect(validateConsumption({ day: "2026-12-01", quantityMt: -1, fuelType: "MGO" })).toContain("quantity must be non-negative");
  });
});
import { varianceStatus, voyageVariance } from "./logic";

describe("расхождение план-факт по топливу", () => {
  it("превышение сверх порога — критично", () => expect(varianceStatus(18)).toBe("critical"));
  it("небольшое превышение — внимание", () => expect(varianceStatus(5)).toBe("warning"));
  it("экономия — норма", () => expect(varianceStatus(-4)).toBe("ok"));
  it("итоги и процент считаются", () => {
    const v = voyageVariance([{ fuel_type: "VLSFO", planned_mt: 22, consumed_mt: 26 }]);
    expect(v.plannedMt).toBe(22);
    expect(v.consumedMt).toBe(26);
    expect(v.varianceMt).toBe(4);
    expect(v.variancePct).toBe(18.2);
    expect(v.status).toBe("critical");
  });
  it("разбивка по видам топлива", () => {
    const v = voyageVariance([
      { fuel_type: "VLSFO", planned_mt: 20, consumed_mt: 21 },
      { fuel_type: "MGO", planned_mt: 5, consumed_mt: 9 }
    ], 10);
    expect(v.byFuel).toHaveLength(2);
    expect(v.byFuel[0].status).toBe("warning");
    expect(v.byFuel[1].status).toBe("critical");
  });
  it("без плана процент не делится на ноль", () => {
    const v = voyageVariance([{ fuel_type: "MGO", planned_mt: 0, consumed_mt: 3 }]);
    expect(v.variancePct).toBe(0);
    expect(v.status).toBe("ok");
  });
});