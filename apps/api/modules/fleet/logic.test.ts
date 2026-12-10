import { describe, expect, it } from "vitest";
import { canTransition, certificateState, daysUntil, isOverdue, nextDue } from "./logic";

const today = new Date("2026-12-10T00:00:00Z");

describe("наряды", () => {
  it("открытый наряд берётся в работу", () => expect(canTransition("open", "in_progress")).toBe(true));
  it("закрытый наряд не переоткрывается", () => expect(canTransition("done", "in_progress")).toBe(false));
  it("неизвестный статус отклоняется", () => expect(canTransition("nope", "done")).toBe(false));
});

describe("сроки ТО", () => {
  it("следующая дата считается от последней", () => expect(nextDue("2026-12-01", 90)).toBe("2027-03-01"));
  it("просрочка определяется", () => expect(isOverdue("2026-12-01", today)).toBe(true));
  it("будущая дата не просрочена", () => expect(isOverdue("2027-01-15", today)).toBe(false));
  it("без даты просрочки нет", () => expect(isOverdue(null, today)).toBe(false));
});

describe("сертификаты", () => {
  it("истёкший помечается expired", () => expect(certificateState("2026-12-01", today)).toBe("expired"));
  it("истекающий в течение 30 дней — warning", () => expect(certificateState("2026-12-25", today)).toBe("warning"));
  it("далёкий срок — ok", () => expect(certificateState("2027-06-01", today)).toBe("ok"));
  it("разница дней считается верно", () => expect(daysUntil("2026-12-20", today)).toBe(10));
});