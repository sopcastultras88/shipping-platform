import { Module } from "@nestjs/common";
import { AuditService } from "../audit.service";
import { AuthService } from "../auth.service";
import { DevAuthGuard } from "../dev-auth.guard";
import { MasterDataService } from "./masterdata.service";
import { MasterDataController } from "./masterdata.controller";

@Module({
  controllers: [MasterDataController],
  providers: [AuditService, AuthService, DevAuthGuard, MasterDataService],
  exports: [MasterDataService]
})
export class MasterDataModule {}