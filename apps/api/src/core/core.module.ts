import { Module } from "@nestjs/common";
import { AuditService } from "./audit.service";
import { AuthService } from "./auth.service";
import { DevAuthGuard } from "./dev-auth.guard";
import { CoreController } from "./core.controller";

@Module({
  controllers: [CoreController],
  providers: [AuditService, AuthService, DevAuthGuard],
  exports: [AuditService, AuthService]
})
export class CoreModule {}