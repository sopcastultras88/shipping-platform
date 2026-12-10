import { Module } from "@nestjs/common";
import { AuditService } from "../audit.service";
import { AuthService } from "../auth.service";
import { DevAuthGuard } from "../dev-auth.guard";
import { OneCController } from "./onec.controller";

@Module({ controllers: [OneCController], providers: [AuditService, AuthService, DevAuthGuard] })
export class IntegrationsModule {}