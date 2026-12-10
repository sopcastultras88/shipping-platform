import { Body, Controller, Get, Post, Req, UseGuards, ForbiddenException } from "@nestjs/common";
import { DevAuthGuard, type AuthedRequest } from "../dev-auth.guard";
import { AuditService } from "../audit.service";

// Заглушка обмена с 1С: контракт зафиксирован, реализация обмена появится позже.
@Controller("core/integrations/1c")
@UseGuards(DevAuthGuard)
export class OneCController {
  constructor(private readonly audit: AuditService) {}

  @Get("health")
  health() {
    return { connector: "1c", mode: "stub", version: "v1", supported: ["documents.import", "counterparties.read"] };
  }

  @Post("exchange")
  async exchange(@Req() req: AuthedRequest, @Body() body: { documents?: unknown[] }) {
    if (!req.user!.permissions.includes("core.integration.write")) throw new ForbiddenException("core.integration.write required");
    const documents = body?.documents ?? [];
    await this.audit.append({
      tenantId: req.user!.tenantId,
      actorEmail: req.user!.email,
      action: "integration.1c.exchange",
      entityType: "integration",
      payload: { documents: documents.length, mode: "stub" }
    });
    return { accepted: documents.length, applied: 0, mode: "stub" };
  }
}