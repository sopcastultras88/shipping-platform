import { describe, expect, it } from "vitest";
import { dedupeKey, daysLeft, severityFor, sortAlerts, toDay, validateThreshold } from "./logic";

const today = new Date("2026-12-10T00:00:00Z");

describe("остаток дней", () => {
  it("считается в днях", () => expect(daysLeft("2026-12-25", today)).toBe(15));
  it("просрочка отрицательна", () => expect(daysLeft("2026-12-01", today)).toBe(-9));
  it("без срока неизвестен", () => expect(daysLeft(null, today)).toBeNull());
});

describe("нормализация даты", () => {
  it("объект даты превращается в день", () => expect(toDay(new Date("2026-12-20T00:00:00Z"))).toBe("2026-12-20"));
  it("строка с временем обрезается", () => expect(toDay("2026-12-20T15:00:00Z")).toBe("2026-12-20"));
  it("пустое значение даёт null", () => expect(toDay(null)).toBeNull());
});

describe("важность", () => {
  it("просроченное критично", () => expect(severityFor(-1)).toBe("critical"));
  it("в пределах двух недель предупреждение", () => expect(severityFor(10)).toBe("warning"));
  it("далёкий срок информационный", () => expect(severityFor(30)).toBe("info"));
  it("без срока информационный", () => expect(severityFor(null)).toBe("info"));
});

describe("ключ дедупликации", () => {
  it("собирается из правила, сущности и срока", () => expect(dedupeKey("docs.expiring", "document", "abc", "2026-12-25")).toBe("docs.expiring:document:abc:2026-12-25"));
  it("без идентификатора и срока не ломается", () => expect(dedupeKey("x", "y", null, null)).toBe("x:y:none:none"));
});

describe("порог", () => {
  it("дробное значение отклоняется", () => expect(validateThreshold(1.5)).toContain("thresholdDays must be an integer"));
  it("отрицательное отклоняется", () => expect(validateThreshold(-1)).toContain("thresholdDays must be between 0 and 365"));
  it("365 отклоняется как граница", () => expect(validateThreshold(365)).toEqual([]));
  it("366 отклоняется", () => expect(validateThreshold(366)).toContain("thresholdDays must be between 0 and 365"));
});

describe("сортировка", () => {
  it("критичные выше информационных", () => {
    const sorted = sortAlerts([{ severity: "info", due_on: "2026-12-01" }, { severity: "critical", due_on: "2027-01-01" }, { severity: "warning", due_on: "2026-12-20" }]);
    expect(sorted.map((x) => x.severity)).toEqual(["critical", "warning", "info"]);
  });
  it("внутри важности раньше срочные", () => {
    const sorted = sortAlerts([{ severity: "warning", due_on: "2026-12-20" }, { severity: "warning", due_on: "2026-12-12" }]);
    expect(sorted[0].due_on).toBe("2026-12-12");
  });
});