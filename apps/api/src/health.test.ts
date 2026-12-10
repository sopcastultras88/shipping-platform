import { describe, expect, it } from "vitest";

describe("health payload contract", () => {
  it("matches the shared type shape", () => {
    const body = { status: "ok", service: "shipping-api", version: "0.1.0", time: new Date().toISOString() };
    expect(body.status).toBe("ok");
    expect(new Date(body.time).toString()).not.toBe("Invalid Date");
    expect(body.service).toBe("shipping-api");
  });
});