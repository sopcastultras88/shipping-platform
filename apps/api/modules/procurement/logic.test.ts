import { describe, expect, it } from "vitest";
import { canApprove, canTransition, totalEstimate, validateLines } from "./logic";

describe("статусы заявки", () => {
  it("черновик отправляется", () => expect(canTransition("draft", "submitted")).toBe(true));
  it("полученную заявку нельзя отправить заново", () => expect(canTransition("received", "submitted")).toBe(false));
  it("согласованную можно заказать", () => expect(canTransition("approved", "ordered")).toBe(true));
  it("неизвестный статус отклоняется", () => expect(canTransition("nope", "approved")).toBe(false));
});

describe("согласование", () => {
  it("автор не согласует свою заявку", () => expect(canApprove("captain@demo.shipping", "Captain@demo.shipping")).toBe(false));
  it("другой пользователь согласует", () => expect(canApprove("captain@demo.shipping", "ops@demo.shipping")).toBe(true));
});

describe("строки заявки", () => {
  it("пустой список отклоняется", () => expect(validateLines([])).toContain("at least one line is required"));
  it("нулевое количество отклоняется", () => expect(validateLines([{ description: "Фильтр", quantity: 0, unitCode: "KG" }]).length).toBe(1));
  it("корректная строка проходит", () => expect(validateLines([{ description: "Фильтр", quantity: 2, unitCode: "KG" }])).toEqual([]));
});

describe("оценка стоимости", () => {
  it("считает сумму по строкам", () => expect(totalEstimate([{ quantity: 2, estPrice: 10.5 }, { quantity: 1, estPrice: 5 }])).toBe(26));
  it("без цен даёт ноль", () => expect(totalEstimate([{ quantity: 3 }])).toBe(0));
});