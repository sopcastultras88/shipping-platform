import { Module } from "@nestjs/common";
import { HealthController } from "./health.controller";
import { CoreModule } from "./core/core.module";
import { CoreModulesModule } from "./core/modules/modules.module";

@Module({ imports: [CoreModule, CoreModulesModule], controllers: [HealthController] })
export class AppModule {}