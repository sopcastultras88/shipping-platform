import { describe, expect, it } from "vitest";
import { findBerthConflict, intervalsOverlap, productivity, stayHours, validateCall } from "./logic";

describe("занятость причала", () => {
  const a = { arrived_at: "2026-12-01T00:00:00Z", departed_at: "2026-12-03T00:00:00Z", status: "berthed" };
  it("пересекающиеся заходы конфликтуют", () => expect(intervalsOverlap(a, { arrived_at: "2026-12-02T00:00:00Z", departed_at: "2026-12-04T00:00:00Z", status: "planned" })).toBe(true));
  it("соседние заходы не конфликтуют", () => expect(intervalsOverlap(a, { arrived_at: "2026-12-03T00:00:00Z", departed_at: "2026-12-05T00:00:00Z", status: "planned" })).toBe(false));
  it("активный заход без отхода блокирует причал", () => expect(findBerthConflict([a], { arrived_at: "2026-12-10T00:00:00Z", status: "planned" })).toBeTruthy());
  it("отменённый заход не блокирует", () => expect(findBerthConflict([{ ...a, status: "cancelled" }], { arrived_at: "2026-12-02T00:00:00Z", status: "planned" })).toBeNull());
});

describe("стоянка и темп", () => {
  it("стоянка считается в часах", () => expect(stayHours({ arrived_at: "2026-12-01T00:00:00Z", departed_at: "2026-12-01T12:00:00Z", status: "departed" })).toBe(12));
  it("без отхода стоянка неизвестна", () => expect(stayHours({ arrived_at: "2026-12-01T00:00:00Z", status: "berthed" })).toBeNull());
  it("темп обработки тонн в час", () => expect(productivity(1200, "2026-12-01T00:00:00Z", "2026-12-01T24:00:00Z")).toBe(50));
  it("без окончания темп не считается", () => expect(productivity(1200, "2026-12-01T00:00:00Z", null)).toBeNull());
});

describe("валидация захода", () => {
  it("без времени прибытия отклоняется", () => expect(validateCall({})).toContain("arrivedAt is required"));
  it("корректное время проходит", () => expect(validateCall({ arrivedAt: "2026-12-01T00:00:00Z" })).toEqual([]));
});