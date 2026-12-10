import { Module } from "@nestjs/common";
import { AuditService } from "../audit.service";
import { AuthService } from "../auth.service";
import { DevAuthGuard } from "../dev-auth.guard";
import { ModuleRegistryService } from "./registry.service";
import { ModuleLoaderService } from "./module-loader.service";
import { ModulesController } from "./modules.controller";

@Module({
  controllers: [ModulesController],
  providers: [AuditService, AuthService, DevAuthGuard, ModuleRegistryService, ModuleLoaderService],
  exports: [ModuleRegistryService, ModuleLoaderService]
})
export class CoreModulesModule {}