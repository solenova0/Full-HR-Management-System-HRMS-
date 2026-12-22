import { CanActivate, ExecutionContext, Injectable } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { Reflector } from "@nestjs/core";
import type { Request } from "express";
import type { DataScope } from "@hrms/contracts";
import { highestScope } from "@hrms/contracts";
import { IS_PUBLIC_KEY, type AuthUser } from "../decorators";
import { unauthorized } from "../errors";
import { PrismaService } from "../prisma/prisma.service";
import { TenantPrismaService } from "../prisma/tenant-prisma.service";

interface AccessTokenPayload {
  sub: string;
  tenantId: string;
  membershipId: string;
  sid: string;
  type: "access";
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
    private readonly tenantPrisma: TenantPrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<Request & { user?: AuthUser; tenantId?: string }>();
    const header = request.header("authorization");
    if (!header?.startsWith("Bearer ")) throw unauthorized("AUTHENTICATION_REQUIRED");
    const token = header.slice(7).trim();
    let payload: AccessTokenPayload;
    try {
      payload = await this.jwt.verifyAsync<AccessTokenPayload>(token);
    } catch {
      throw unauthorized("INVALID_TOKEN", "Your session token is invalid or expired");
    }
    if (payload.type !== "access" || !payload.tenantId || !payload.sid || !payload.membershipId) {
      throw unauthorized("INVALID_TOKEN", "Your session token is invalid");
    }

    const user = await this.tenantPrisma.run(payload.tenantId, async (tx) => {
      const [session, membership, account] = await Promise.all([
        tx.session.findUnique({ where: { id: payload.sid } }),
        tx.membership.findUnique({ where: { id: payload.membershipId } }),
        tx.user.findUnique({ where: { id: payload.sub } }),
      ]);
      if (
        !session ||
        session.tenantId !== payload.tenantId ||
        session.userId !== payload.sub ||
        session.revokedAt ||
        session.expiresAt.getTime() <= Date.now()
      ) {
        throw unauthorized("SESSION_INVALID", "Your session has expired or was revoked");
      }
      if (
        !membership ||
        membership.status !== "ACTIVE" ||
        membership.userId !== payload.sub ||
        membership.tenantId !== payload.tenantId
      ) {
        throw unauthorized("MEMBERSHIP_INACTIVE", "Your membership is not active");
      }
      if (!account || account.status !== "ACTIVE") {
        throw unauthorized("ACCOUNT_INACTIVE", "Your account is not active");
      }

      const membershipRoles = await tx.membershipRole.findMany({
        where: { membershipId: membership.id },
        select: { roleId: true },
      });
      const roles = membershipRoles.length
        ? await tx.role.findMany({
            where: { id: { in: membershipRoles.map((row) => row.roleId) } },
            select: { id: true, slug: true, name: true, dataScope: true },
          })
        : [];
      const rolePermissions = roles.length
        ? await tx.rolePermission.findMany({
            where: { roleId: { in: roles.map((role) => role.id) } },
            select: { permissionId: true },
          })
        : [];
      const permissions = rolePermissions.length
        ? await tx.permission.findMany({
            where: { id: { in: [...new Set(rolePermissions.map((row) => row.permissionId))] } },
            select: { key: true },
          })
        : [];
      const dataScope: DataScope = highestScope(roles.map((role) => role.dataScope));

      return {
        userId: account.id,
        tenantId: payload.tenantId,
        membershipId: membership.id,
        sessionId: session.id,
        email: account.email,
        firstName: account.firstName,
        lastName: account.lastName,
        roles,
        permissions: permissions.map((permission) => permission.key),
        dataScope,
        employeeId: membership.employeeId,
      } satisfies AuthUser;
    });

    request.user = user;
    request.tenantId = payload.tenantId;
    return true;
  }
}
