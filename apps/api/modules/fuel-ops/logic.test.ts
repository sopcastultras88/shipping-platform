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