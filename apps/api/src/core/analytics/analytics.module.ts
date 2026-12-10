import { Module } from "@nestjs/common";
import { AuthService } from "../auth.service";
import { DevAuthGuard } from "../dev-auth.guard";
import { AnalyticsService } from "./analytics.service";
import { AnalyticsController } from "./analytics.controller";

@Module({ controllers: [AnalyticsController], providers: [AnalyticsService, AuthService, DevAuthGuard] })
export class AnalyticsModule {}