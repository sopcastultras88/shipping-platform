import { Module } from "@nestjs/common";
import { HealthController } from "./health.controller";
import { CoreModule } from "./core/core.module";
import { CoreModulesModule } from "./core/modules/modules.module";
import { MasterDataModule } from "./core/masterdata/masterdata.module";
import { SyncModule } from "./core/sync/sync.module";
import { AnalyticsModule } from "./core/analytics/analytics.module";
import { IntegrationsModule } from "./core/integrations/integrations.module";

@Module({
  imports: [CoreModule, CoreModulesModule, MasterDataModule, SyncModule, AnalyticsModule, IntegrationsModule],
  controllers: [HealthController]
})
export class AppModule {}