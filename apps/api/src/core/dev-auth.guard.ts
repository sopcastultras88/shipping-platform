import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from "@nestjs/common";
import { AuthService, type SessionUser } from "./auth.service";

export interface AuthedRequest {
  headers: Record<string, string | string[] | undefined>;
  user?: SessionUser;
}

// Временный контур доступа до подключения Keycloak: доверяет заголовкам.
// В production выключен полностью.
@Injectable()
export class DevAuthGuard implements CanActivate {
  constructor(private readonly auth: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (process.env.NODE_ENV === "production") {
      throw new ForbiddenException("dev auth is disabled in production");
    }
    const req = context.switchToHttp().getRequest<AuthedRequest>();
    const tenantCode = String(req.headers["x-tenant-code"] ?? "demo");
    const email = String(req.headers["x-user-email"] ?? "");
    const user = await this.auth.resolve(tenantCode, email);
    req.user = user;
    return true;
  }
}