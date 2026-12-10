import { Controller, Get, Param, Post, Req, UseGuards, ForbiddenException } from "@nestjs/common";
import { DevAuthGuard, type AuthedRequest } from "../dev-auth.guard";
import { ModuleRegistryService } from "./registry.service";

@Controller("core/modules")
@UseGuards(DevAuthGuard)
export class ModulesController {
  constructor(private readonly registry: ModuleRegistryService) {}

  private require(req: AuthedRequest, permission: string): void {
    if (!req.user!.permissions.includes(permission)) throw new ForbiddenException(permission + " required");
  }

  @Get()
  async list(@Req() req: AuthedRequest) {
    this.require(req, "core.module.read");
    const items = await this.registry.list(req.user!.tenantId);
    return { items };
  }

  @Post(":id/install")
  async install(@Req() req: AuthedRequest, @Param("id") id: string) {
    this.require(req, "core.module.write");
    await this.registry.install(req.user!.tenantId, id, req.user!.email);
    return { ok: true, module: id, state: "installed" };
  }

  @Post(":id/activate")
  async activate(@Req() req: AuthedRequest, @Param("id") id: string) {
    this.require(req, "core.module.write");
    await this.registry.setState(req.user!.tenantId, id, "active", req.user!.email);
    return { ok: true, module: id, state: "active" };
  }

  @Post(":id/deactivate")
  async deactivate(@Req() req: AuthedRequest, @Param(":id") id: string) {
    this.require(req, "core.module.write");
    await this.registry.setState(req.user!.tenantId, id, "disabled", req.user!.email);
    return { ok: true, module: id, state: "disabled" };
  }
}