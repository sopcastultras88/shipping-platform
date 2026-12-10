import { Controller, Get, Query, Req, UseGuards, ForbiddenException } from "@nestjs/common";
import { AuditService } from "./audit.service";
import { DevAuthGuard, type AuthedRequest } from "./dev-auth.guard";

@Controller("core")
@UseGuards(DevAuthGuard)
export class CoreController {
  constructor(private readonly audit: AuditService) {}

  @Get("me")
  me(@Req() req: AuthedRequest) {
    const u = req.user!;
    return { id: u.id, tenantId: u.tenantId, tenantCode: u.tenantCode, email: u.email, fullName: u.fullName, roles: u.roles, permissions: u.permissions, scopes: u.scopes };
  }

  @Get("audit")
  async auditList(@Req() req: AuthedRequest, @Query("limit") limit?: string) {
    const u = req.user!;
    if (!u.permissions.includes("core.audit.read")) throw new ForbiddenException("core.audit.read required");
    const rows = await this.audit.list(u.tenantId, Number(limit ?? 20));
    await this.audit.append({ tenantId: u.tenantId, actorEmail: u.email, action: "core.audit.read", entityType: "audit_event" });
    return { items: rows };
  }
}