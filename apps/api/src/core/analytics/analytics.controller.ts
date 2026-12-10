import { Controller, Get, Req, UseGuards, ForbiddenException } from "@nestjs/common";
import { DevAuthGuard, type AuthedRequest } from "../dev-auth.guard";
import { AnalyticsService } from "./analytics.service";

@Controller("core/analytics")
@UseGuards(DevAuthGuard)
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  @Get("kpi")
  async kpi(@Req() req: AuthedRequest) {
    if (!req.user!.permissions.includes("analytics.read")) throw new ForbiddenException("analytics.read required");
    const [fleet, efficiency] = await Promise.all([
      this.analytics.fleet(req.user!.tenantId),
      this.analytics.efficiency(req.user!.tenantId)
    ]);
    return { fleet, efficiency };
  }
}