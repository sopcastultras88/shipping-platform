import { Body, Controller, Get, Post, Query, Req, UseGuards, ForbiddenException } from "@nestjs/common";
import { DevAuthGuard, type AuthedRequest } from "../dev-auth.guard";
import { SyncService, type SyncOperation } from "./sync.service";

@Controller("core/sync")
@UseGuards(DevAuthGuard)
export class SyncController {
  constructor(private readonly sync: SyncService) {}

  @Post("push")
  async push(@Req() req: AuthedRequest, @Body() body: { operations?: SyncOperation[] }) {
    if (!req.user!.permissions.includes("voyage.write")) throw new ForbiddenException("voyage.write required");
    const results = await this.sync.push(req.user!.tenantId, req.user!.email, body.operations ?? []);
    return { results };
  }

  @Get("pull")
  async pull(@Req() req: AuthedRequest, @Query("since") since?: string, @Query("limit") limit?: string) {
    if (!req.user!.permissions.includes("voyage.read")) throw new ForbiddenException("voyage.read required");
    return this.sync.pull(req.user!.tenantId, since, Number(limit ?? 100));
  }
}