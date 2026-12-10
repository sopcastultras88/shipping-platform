import { describe, expect, it } from "vitest";
import { MAX_SIZE_BYTES, expiryState, nextVersion, validateUpload } from "./logic";

describe("загрузка документа", () => {
  it("корректный файл проходит", () => expect(validateUpload({ filename: "a.pdf", contentType: "application/pdf", sizeBytes: 1024 })).toEqual([]));
  it("слишком большой файл отклоняется", () => expect(validateUpload({ filename: "a.pdf", contentType: "application/pdf", sizeBytes: MAX_SIZE_BYTES + 1 })).toContain("file exceeds 5 MB"));
  it("недопустимый тип отклоняется", () => expect(validateUpload({ filename: "a.exe", contentType: "application/x-msdownload", sizeBytes: 10 })).toContain("content type is not allowed"));
  it("пустой файл отклоняется", () => expect(validateUpload({ filename: "a.pdf", contentType: "application/pdf", sizeBytes: 0 })).toContain("file is empty"));
});

describe("версии", () => {
  it("первая версия — 1", () => expect(nextVersion([])).toBe(1));
  it("следующая версия на единицу больше", () => expect(nextVersion([1, 2, 3])).toBe(4));
});

describe("срок действия", () => {
  const today = new Date("2026-12-10T00:00:00Z");
  it("без срока — none", () => expect(expiryState(null, today)).toBe("none"));
  it("истёк — expired", () => expect(expiryState("2026-12-01", today)).toBe("expired"));
  it("истекает — warning", () => expect(expiryState("2026-12-25", today)).toBe("warning"));
  it("далёкий срок — ok", () => expect(expiryState("2027-06-01", today)).toBe("ok"));
});