import { describe, expect, it } from "vitest";
import { calculateStatement, canApprove, validateStatement } from "./logic";

const params = { laytimeHours: 72, demurragePerDay: 12000, despatchPerDay: 6000 };

describe("расчёт сталийного времени", () => {
  it("укладывается в сталийное время без штрафа", () => {
    const r = calculateStatement({ commencedAt: "2026-12-01T00:00:00Z", completedAt: "2026-12-03T00:00:00Z" }, params);
    expect(r.usedHours).toBe(48);
    expect(r.direction).toBe("despatch");
    expect(r.amount).toBe(6000);
  });

  it("простой сверх сталийного времени даёт демередж", () => {
    const r = calculateStatement({ commencedAt: "2026-12-01T00:00:00Z", completedAt: "2026-12-05T00:00:00Z" }, params);
    expect(r.usedHours).toBe(96);
    expect(r.demurrageHours).toBe(24);
    expect(r.amount).toBe(12000);
  });

  it("погодные перерывы вычитаются", () => {
    const r = calculateStatement({
      commencedAt: "2026-12-01T00:00:00Z",
      completedAt: "2026-12-05T00:00:00Z",
      exceptions: [{ from: "2026-12-02T00:00:00Z", to: "2026-12-03T00:00:00Z" }]
    }, params);
    expect(r.excludedHours).toBe(24);
    expect(r.usedHours).toBe(72);
    expect(r.direction).toBe("none");
  });

  it("частичный день считается пропорционально", () => {
    const r = calculateStatement({ commencedAt: "2026-12-01T00:00:00Z", completedAt: "2026-12-04T12:00:00Z" }, params);
    expect(r.usedHours).toBe(84);
    expect(r.demurrageHours).toBe(12);
    expect(r.amount).toBe(6000);
  });
});

describe("валидация и утверждение", () => {
  it("окончание раньше начала отклоняется", () => {
    expect(validateStatement({ commencedAt: "2026-12-05T00:00:00Z", completedAt: "2026-12-01T00:00:00Z" })).toContain("completedAt must be after commencedAt");
  });
  it("автор не утверждает свой расчёт", () => {
    expect(canApprove("draft", "ops@demo.shipping", "ops@demo.shipping")).toBe("author cannot approve own statement");
  });
  it("утверждённый нельзя утвердить повторно", () => {
    expect(canApprove("approved", "admin@demo.shipping", "ops@demo.shipping")).toBe("statement is already approved");
  });
});