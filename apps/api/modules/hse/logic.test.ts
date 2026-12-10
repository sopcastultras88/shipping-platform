import { describe, expect, it } from "vitest";
import { canClose, canTransition, closeBlockers, severityWeight, validateIncident } from "./logic";

describe("статусы инцидента", () => {
  it("зарегистрированный уходит в расследование", () => expect(canTransition("reported", "investigating")).toBe(true));
  it("нельзя закрыть минуя CAPA", () => expect(canTransition("reported", "closed")).toBe(false));
  it("из CAPA можно закрыть", () => expect(canTransition("capa", "closed")).toBe(true));
  it("закрытый не переоткрывается", () => expect(canTransition("closed", "investigating")).toBe(false));
});

describe("условия закрытия", () => {
  it("без причины отказано", () => expect(closeBlockers(null, [{ status: "done" }])).toContain("root cause is required"));
  it("без CAPA отказано", () => expect(closeBlockers("износ", [])).toContain("at least one CAPA is required"));
  it("открытая CAPA блокирует", () => expect(closeBlockers("износ", [{ status: "open" }])).toContain("all CAPA must be closed"));
  it("всё закрыто — можно", () => expect(canClose("износ", [{ status: "done" }])).toBe(true));
});

describe("валидация инцидента", () => {
  it("неизвестный вид отклоняется", () => expect(validateIncident({ kind: "fire", severity: "low", description: "x", occurredAt: "2026-12-10T10:00:00Z" })).toContain("unknown kind"));
  it("без описания отклоняется", () => expect(validateIncident({ kind: "injury", severity: "low", description: "  ", occurredAt: "2026-12-10T10:00:00Z" })).toContain("description is required"));
  it("корректный проходит", () => expect(validateIncident({ kind: "near_miss", severity: "medium", description: "Сорвался трос", occurredAt: "2026-12-10T10:00:00Z" })).toEqual([]));
});

describe("вес важности", () => {
  it("критический тяжелее низкого", () => expect(severityWeight("critical")).toBeGreaterThan(severityWeight("low")));
  it("неизвестный даёт ноль", () => expect(severityWeight("nope")).toBe(0));
});