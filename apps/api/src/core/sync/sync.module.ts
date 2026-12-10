import { Module } from "@nestjs/common";
import { AuditService } from "../audit.service";
import { AuthService } from "../auth.service";
import { DevAuthGuard } from "../dev-auth.guard";
import { SyncService } from "./sync.service";
import { SyncController } from "./sync.controller";

@Module({
  controllers: [SyncController],
  providers: [AuditService, AuthService, DevAuthGuard, SyncService],
  exports: [SyncService]
})
export class SyncModule {}