import { describe, expect, it } from "vitest";
import { computeEstimate, daysBetween, legsFromPorts, nextVoyageNumber, validateRoute, validateSchedule, validateTerms } from "./estimate";

describe("доход", () => {
  it("за тонну умножает количество на ставку", () => {
    const e = computeEstimate({ terms: { quantity: 5000, unitCode: "MT", freightBasis: "per_unit", freightRate: 28, currency: "USD" } });
    expect(e.revenue).toBe(140000);
  });
  it("люмпсум берёт ставку целиком", () => {
    const e = computeEstimate({ terms: { freightBasis: "lumpsum", freightRate: 250000, currency: "USD" } });
    expect(e.revenue).toBe(250000);
  });
  it("комиссия вычитается из дохода", () => {
    const e = computeEstimate({ terms: { quantity: 1000, unitCode: "MT", freightBasis: "per_unit", freightRate: 100, currency: "USD", commissionPct: 2.5 } });
    expect(e.commission).toBe(2500);
    expect(e.revenueNet).toBe(97500);
  });
});

describe("затраты и экономика", () => {
  const base = { quantity: 5000, unitCode: "MT", freightBasis: "per_unit" as const, freightRate: 28, currency: "USD" };
  it("топливо, порт и прочее складываются раздельно", () => {
    const e = computeEstimate({
      terms: base,
      fuel: [{ fuelType: "VLSFO", plannedMt: 100, pricePerMt: 600 }, { fuelType: "MGO", plannedMt: 10, pricePerMt: 900 }],
      costs: [{ category: "port", amount: 12000 }, { category: "agency", amount: 3000 }, { category: "crew", amount: 5000 }]
    });
    expect(e.fuelCost).toBe(69000);
    expect(e.portCost).toBe(15000);
    expect(e.otherCost).toBe(5000);
    expect(e.totalCost).toBe(89000);
    expect(e.margin).toBe(51000);
  });
  it("TCE делится на дни рейса и не делится на ноль", () => {
    const e = computeEstimate({ terms: base, costs: [{ category: "port", amount: 0 }], plannedStart: "2026-12-01", plannedEnd: "2026-12-11" });
    expect(e.days).toBe(10);
    expect(e.tcePerDay).toBe(14000);
    const same = computeEstimate({ terms: base, plannedStart: "2026-12-01", plannedEnd: "2026-12-01" });
    expect(same.days).toBe(1);
  });
  it("ставка безубыточности делит затраты на количество", () => {
    const e = computeEstimate({ terms: base, fuel: [{ fuelType: "VLSFO", plannedMt: 50, pricePerMt: 600 }] });
    expect(e.breakeven).toBe(6);
  });
  it("курс даёт сумму в базовой валюте", () => {
    const e = computeEstimate({ terms: { ...base, currency: "EUR", fxRate: 1.1 } });
    expect(e.margin).toBe(140000);
    expect(e.marginBase).toBe(154000);
  });
});

describe("проверки", () => {
  it("базис за тонну требует количество и единицу", () => {
    const errors = validateTerms({ freightBasis: "per_unit", freightRate: 10, currency: "USD" });
    expect(errors).toContain("quantity must be positive for per_unit freight");
    expect(errors).toContain("unitCode is required for per_unit freight");
  });
  it("валюта из трёх букв", () => {
    expect(validateTerms({ freightBasis: "lumpsum", freightRate: 1, currency: "US" })).toContain("currency must be a three-letter code");
  });
  it("конец раньше начала отклоняется", () => {
    expect(validateSchedule("2026-12-10", "2026-12-01")).toContain("plannedEnd must not be earlier than plannedStart");
  });
  it("порт погрузки не равен выгрузке", () => {
    expect(validateRoute("a", "a")).toContain("load and discharge ports must differ");
  });
  it("не больше трёх промежуточных портов", () => {
    expect(validateRoute("a", "b", ["c", "d", "e", "f"])).toContain("no more than three intermediate ports");
  });
});

describe("вспомогательное", () => {
  it("дни считаются включительно по датам", () => expect(daysBetween("2026-12-01", "2026-12-05")).toBe(4));
  it("следующий номер продолжает нумерацию", () => expect(nextVoyageNumber(["VOY-2026-100", "VOY-2026-102"], 2026)).toBe("VOY-2026-103"));
  it("первый номер года — 100", () => expect(nextVoyageNumber([], 2026)).toBe("VOY-2026-100"));
  it("переходы строятся по цепочке портов", () => expect(legsFromPorts(["a", "b", "c"])).toEqual([{ from: "a", to: "b" }, { from: "b", to: "c" }]));
});