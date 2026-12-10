import { Controller, Get, Res } from "@nestjs/common";
import type { Response } from "express";
import { Pool } from "pg";
import type { HealthPayload } from "@shipping/contracts";

const pool = process.env.DATABASE_URL ? new Pool({ connectionString: process.env.DATABASE_URL, max: 2 }) : null;

function payload(checks?: Record<string, "ok" | "fail">): HealthPayload {
  return {
    status: checks && Object.values(checks).some((v) => v === "fail") ? "degraded" : "ok",
    service: "shipping-api",
    version: process.env.APP_VERSION ?? "0.1.0",
    time: new Date().toISOString(),
    checks
  };
}

@Controller("health")
export class HealthController {
  @Get()
  live(): HealthPayload {
    return payload();
  }

  @Get("ready")
  async ready(@Res() res: Response): Promise<void> {
    const checks: Record<string, "ok" | "fail"> = {};
    if (pool) {
      try {
        await pool.query("select 1");
        checks.db = "ok";
      } catch {
        checks.db = "fail";
      }
    }
    const body = payload(checks);
    res.status(body.status === "ok" ? 200 : 503).json(body);
  }
}