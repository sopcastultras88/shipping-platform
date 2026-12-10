import { Injectable, UnauthorizedException } from "@nestjs/common";
import { adminPool, withTenant } from "./db";

export interface SessionUser {
  id: string;
  tenantId: string;
  tenantCode: string;
  email: string;
  fullName: string;
  roles: string[];
  permissions: string[];
  scopes: Array<{ type: string; id: string | null }>;
}

@Injectable()
export class AuthService {
  async resolve(tenantCode: string, email: string): Promise<SessionUser> {
    const tenant = await adminPool.query("select id, code from core.tenant where code = $1", [tenantCode]);
    if (tenant.rowCount === 0) throw new UnauthorizedException("tenant not found");
    const tenantId: string = tenant.rows[0].id;

    return withTenant(tenantId, async (client) => {
      const user = await client.query("select id, email, full_name, status from core.app_user where lower(email) = lower($1)", [email]);
      if (user.rowCount === 0 || user.rows[0].status !== "active") throw new UnauthorizedException("user not found");

      const roles = await client.query(
        "select r.code, ur.scope_type, ur.scope_id from core.user_role ur join core.role r on r.id = ur.role_id where ur.user_id = $1",
        [user.rows[0].id]
      );
      const perms = await client.query(
        "select distinct rp.permission_code from core.user_role ur join core.role_permission rp on rp.role_id = ur.role_id where ur.user_id = $1",
        [user.rows[0].id]
      );

      return {
        id: user.rows[0].id,
        tenantId,
        tenantCode,
        email: user.rows[0].email,
        fullName: user.rows[0].full_name,
        roles: Array.from(new Set(roles.rows.map((r) => r.code))),
        permissions: perms.rows.map((r) => r.permission_code),
        scopes: roles.rows.map((r) => ({ type: r.scope_type, id: r.scope_id }))
      };
    });
  }
}