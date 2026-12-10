import { describe, expect, it } from "vitest";
import { canTransition, validateNoonReport, voyageProgress } from "./logic";

describe("переходы статусов рейса", () => {
  it("плановый рейс можно начать", () => expect(canTransition("planned", "in_progress")).toBe(true));
  it("завершённый рейс нельзя переоткрыть", () => expect(canTransition("completed", "in_progress")).toBe(false));
  it("рейс в работе можно завершить", () => expect(canTransition("in_progress", "completed")).toBe(true));
  it("неизвестный статус отклоняется", () => expect(canTransition("unknown", "completed")).toBe(false));
});

describe("валидация noon report", () => {
  it("корректный отчёт без ошибок", () => {
    expect(validateNoonReport({ reportedAt: "2026-12-10T08:00:00Z", lat: 40.4, lon: 49.8, speedKn: 12.5, robMt: 340 })).toEqual([]);
  });
  it("широта вне диапазона отклоняется", () => {
    expect(validateNoonReport({ reportedAt: "2026-12-10T08:00:00Z", lat: 120 })).toContain("lat out of range");
  });
  it("отрицательный ROB отклоняется", () => {
    expect(validateNoonReport({ reportedAt: "2026-12-10T08:00:00Z", robMt: -5 })).toContain("ROB cannot be negative");
  });
  it("отчёт без времени отклоняется", () => {
    expect(validateNoonReport({})).toContain("reportedAt is required");
  });
});

describe("прогресс рейса", () => {
  it("половина ног даёт 50 процентов", () => expect(voyageProgress(2, 4)).toBe(50));
  it("нет ног — нулевой прогресс", () => expect(voyageProgress(0, 0)).toBe(0));
});