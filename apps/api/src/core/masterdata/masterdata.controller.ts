import { Body, Controller, Get, Post, Query, Req, UseGuards, ForbiddenException } from "@nestjs/common";
import { DevAuthGuard, type AuthedRequest } from "../dev-auth.guard";
import { MasterDataService, type VesselInput } from "./masterdata.service";

@Controller("core/masterdata")
@UseGuards(DevAuthGuard)
export class MasterDataController {
  constructor(private readonly service: MasterDataService) {}

  private require(req: AuthedRequest, permission: string): void {
    if (!req.user!.permissions.includes(permission)) throw new ForbiddenException(permission + " required");
  }

  @Get("vessels")
  async vessels(@Req() req: AuthedRequest) {
    this.require(req, "masterdata.read");
    return { items: await this.service.vessels(req.user!.tenantId) };
  }

  @Post("vessels")
  async createVessel(@Req() req: AuthedRequest, @Body() body: VesselInput) {
    this.require(req, "masterdata.write");
    return this.service.createVessel(req.user!.tenantId, req.user!.email, body);
  }

  @Get("ports")
  async ports(@Req() req: AuthedRequest) {
    this.require(req, "masterdata.read");
    return { items: await this.service.ports() };
  }

  @Get("counterparties")
  async counterparties(@Req() req: AuthedRequest) {
    this.require(req, "masterdata.read");
    return { items: await this.service.counterparties(req.user!.tenantId) };
  }

  @Get("units")
  async units(@Req() req: AuthedRequest) {
    this.require(req, "masterdata.read");
    return { items: await this.service.units() };
  }

  @Get("currencies")
  async currencies(@Req() req: AuthedRequest) {
    this.require(req, "masterdata.read");
    return { items: await this.service.currencies() };
  }

  @Get("convert")
  async convert(@Req() req: AuthedRequest, @Query("from") from: string, @Query("to") to: string, @Query("value") value: string) {
    this.require(req, "masterdata.read");
    return this.service.convert(from, to, Number(value));
  }
}