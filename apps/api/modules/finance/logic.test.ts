import { describe, expect, it } from "vitest";
import { margin, outstanding, tce, toBase, validateCost, voyageDays } from "./logic";

describe("пересчёт валют", () => {
  it("умножает на курс", () => expect(toBase(1000, 1.7)).toBe(1700));
  it("нулевой курс даёт ноль", () => expect(toBase(1000, 0)).toBe(0));
  it("округляет до копеек", () => expect(toBase(10.005, 1)).toBe(10.01));
});

describe("P&L рейса", () => {
  it("маржа — разница дохода и затрат", () => expect(margin(100000, 62000)).toBe(38000));
  it("TCE считается на сутки рейса", () => expect(tce(100000, 62000, 19)).toBe(2000));
  it("без длительности TCE не считается", () => expect(tce(100000, 62000, null)).toBeNull());
});

describe("срок рейса", () => {
  it("считает дни между датами", () => expect(voyageDays("2026-12-01", "2026-12-20")).toBe(19));
  it("без дат возвращает null", () => expect(voyageDays(null, "2026-12-20")).toBeNull());
});

describe("счета", () => {
  it("остаток к оплате", () => expect(outstanding(1000, 400)).toBe(600));
  it("переплата не даёт отрицательный остаток", () => expect(outstanding(1000, 1200)).toBe(0));
});

describe("валидация затрат", () => {
  it("неизвестная категория отклоняется", () => expect(validateCost({ category: "fun", amount: 1, currency: "USD" })).toContain("unknown category"));
  it("валюта из трёх букв обязательна", () => expect(validateCost({ category: "port", amount: 1, currency: "US" })).toContain("currency must be ISO-4217"));
  it("корректная затрата проходит", () => expect(validateCost({ category: "port", amount: 100, currency: "USD" })).toEqual([]));
});