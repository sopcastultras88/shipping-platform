import { describe, expect, it } from "vitest";
import { canTransition, contractActive, quoteExpired, validateContract } from "./logic";

const today = new Date("2026-12-10T00:00:00Z");

describe("статусы предложения", () => {
  it("черновик отправляется клиенту", () => expect(canTransition("draft", "sent")).toBe(true));
  it("принятое не переоткрывается", () => expect(canTransition("accepted", "sent")).toBe(false));
  it("отправленное можно принять", () => expect(canTransition("sent", "accepted")).toBe(true));
  it("неизвестный статус отклоняется", () => expect(canTransition("nope", "sent")).toBe(false));
});

describe("срок договора", () => {
  it("действующий договор активен", () => expect(contractActive("2026-01-01", "2027-01-01", today)).toBe(true));
  it("истёкший не активен", () => expect(contractActive("2025-01-01", "2026-01-01", today)).toBe(false));
  it("будущий не активен", () => expect(contractActive("2027-01-01", null, today)).toBe(false));
  it("бессрочный активен после начала", () => expect(contractActive("2026-01-01", null, today)).toBe(true));
});

describe("срок предложения", () => {
  it("истёкшее помечается", () => expect(quoteExpired("2026-12-01", today)).toBe(true));
  it("действующее не истекло", () => expect(quoteExpired("2027-01-01", today)).toBe(false));
  it("без срока не истекает", () => expect(quoteExpired(null, today)).toBe(false));
});

describe("валидация договора", () => {
  it("без номера отклоняется", () => expect(validateContract({ kind: "freight", validFrom: "2026-01-01" })).toContain("number is required"));
  it("неизвестный тип отклоняется", () => expect(validateContract({ number: "C-1", kind: "swap", validFrom: "2026-01-01" })).toContain("unknown contract kind"));
  it("корректный проходит", () => expect(validateContract({ number: "C-1", kind: "freight", validFrom: "2026-01-01" })).toEqual([]));
});