import { describe, expect, it } from "vitest";
import { documentState, findConflict, rotationsOverlap, validateRotation } from "./logic";

const today = new Date("2026-12-10T00:00:00Z");

describe("документы экипажа", () => {
  it("истёкший помечается expired", () => expect(documentState("2026-11-15", today)).toBe("expired"));
  it("истекающий в 30 дней — warning", () => expect(documentState("2026-12-20", today)).toBe("warning"));
  it("далёкий срок — ok", () => expect(documentState("2027-06-10", today)).toBe("ok"));
});

describe("ротации", () => {
  const a = { sign_on: "2026-12-01", sign_off: "2027-02-01", status: "planned" };
  it("пересечение по датам определяется", () => expect(rotationsOverlap(a, { sign_on: "2027-01-15", sign_off: "2027-03-15", status: "planned" })).toBe(true));
  it("соседние ротации не пересекаются", () => expect(rotationsOverlap(a, { sign_on: "2027-02-01", sign_off: "2027-04-01", status: "planned" })).toBe(false));
  it("конфликт находится среди активных", () => expect(findConflict([a], { sign_on: "2027-01-01", sign_off: "2027-03-01", status: "planned" })).toBeTruthy());
  it("отменённая ротация не конфликтует", () => expect(findConflict([{ ...a, status: "cancelled" }], { sign_on: "2027-01-01", sign_off: "2027-03-01", status: "planned" })).toBeNull());
});

describe("валидация ротации", () => {
  it("окончание раньше начала отклоняется", () => expect(validateRotation({ signOn: "2027-02-01", signOff: "2027-01-01" })).toContain("signOff must be after signOn"));
  it("без дат отклоняется", () => expect(validateRotation({}).length).toBe(2));
  it("корректная проходит", () => expect(validateRotation({ signOn: "2026-12-01", signOff: "2027-02-01" })).toEqual([]));
});