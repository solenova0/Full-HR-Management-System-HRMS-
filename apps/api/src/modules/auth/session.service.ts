import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import type { Prisma, Session } from "@prisma/client";
import {
  ACCESS_TOKEN_TTL_SECONDS,
  DEFAULT_CURRENCY,
  DEFAULT_TIMEZONE,
  MFA_TOKEN_TTL_SECONDS,
  REFRESH_TOKEN_TTL_DAYS,
} from "@hrms/config";
import type { DataScope } from "@hrms/contracts";
import { highestScope } from "@hrms/contracts";
import { CryptoService } from "../../common/crypto.service";
import { sha256Hex } from "../../common/utils";

export interface AuthContext {
  user: {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
    phone: string | null;
    emailVerified: boolean;
    mfaEnabled: boolean;
    locale: string;
  };
  tenant: {
    id: string;
    name: string;
    slug: string;
    timezone: string;
    currency: string;
    locale: string;
    status: string;
  };
  membership: { id: string; status: string; employeeId: string | null };
  roles: { id: string; slug: string; name: string; dataScope: DataScope }[];
  permissions: string[];
}

export interface IssuedSession {
  accessToken: string;
  refreshToken: string;
  csrfToken: string;
  expiresIn: number;
  sessionExpiresAt: Date;
}

interface TenantSelectionPayload {
  sub: string;
  email: string;
  type: "tenant_select";
}

export interface MfaChallengePayload {
  sub: string;
  email: string;
  tenantSlug?: string;
  type: "mfa_challenge";
}

export interface MfaEnrollmentPayload {
  sub: string;
  email: string;
  tenantId: string;
  membershipId: string;
  type: "mfa_enroll";
}

@Injectable()
export class SessionService {
  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly crypto: CryptoService,
  ) {}

  get accessTtlSeconds(): number {
    const raw = Number(this.config.get<string>("ACCESS_TOKEN_TTL_SECONDS") ?? ACCESS_TOKEN_TTL_SECONDS);
    return Number.isFinite(raw) && raw > 0 ? raw : ACCESS_TOKEN_TTL_SECONDS;
  }

  get refreshTtlDays(): number {
    const raw = Number(this.config.get<string>("REFRESH_TOKEN_TTL_DAYS") ?? REFRESH_TOKEN_TTL_DAYS);
    return Number.isFinite(raw) && raw > 0 ? raw : REFRESH_TOKEN_TTL_DAYS;
  }

  get refreshTtlMs(): number {
    return this.refreshTtlDays * 86_400_000;
  }

  get mfaTtlSeconds(): number {
    const raw = Number(this.config.get<string>("MFA_TOKEN_TTL_SECONDS") ?? MFA_TOKEN_TTL_SECONDS);
    return Number.isFinite(raw) && raw > 0 ? raw : MFA_TOKEN_TTL_SECONDS;
  }

  async signAccessToken(tenantId: string, userId: string, membershipId: string, sessionId: string): Promise<string> {
    return this.jwt.signAsync(
      { sub: userId, tenantId, membershipId, sid: sessionId, type: "access" },
      { expiresIn: this.accessTtlSeconds },
    );
  }

  async signTenantSelectionToken(userId: string, email: string): Promise<string> {
    return this.jwt.signAsync({ sub: userId, email, type: "tenant_select" } satisfies TenantSelectionPayload, {
      expiresIn: 300,
    });
  }

  async verifyTenantSelectionToken(token: string): Promise<TenantSelectionPayload | null> {
    try {
      const payload = await this.jwt.verifyAsync<TenantSelectionPayload>(token);
      return payload.type === "tenant_select" && payload.sub && payload.email ? payload : null;
    } catch {
      return null;
    }
  }

  async signMfaChallengeToken(userId: string, email: string, tenantSlug?: string): Promise<string> {
    const payload: MfaChallengePayload = {
      sub: userId,
      email,
      type: "mfa_challenge",
      ...(tenantSlug ? { tenantSlug } : {}),
    };
    return this.jwt.signAsync(payload, { expiresIn: this.mfaTtlSeconds });
  }

  async verifyMfaChallengeToken(token: string): Promise<MfaChallengePayload | null> {
    try {
      const payload = await this.jwt.verifyAsync<MfaChallengePayload>(token);
      return payload.type === "mfa_challenge" && payload.sub && payload.email ? payload : null;
    } catch {
      return null;
    }
  }

  async signMfaEnrollmentToken(
    userId: string,
    email: string,
    tenantId: string,
    membershipId: string,
  ): Promise<string> {
    const payload: MfaEnrollmentPayload = {
      sub: userId,
      email,
      tenantId,
      membershipId,
      type: "mfa_enroll",
    };
    return this.jwt.signAsync(payload, { expiresIn: this.mfaTtlSeconds });
  }

  async verifyMfaEnrollmentToken(token: string): Promise<MfaEnrollmentPayload | null> {
    try {
      const payload = await this.jwt.verifyAsync<MfaEnrollmentPayload>(token);
      return payload.type === "mfa_enroll" &&
        payload.sub &&
        payload.email &&
        payload.tenantId &&
        payload.membershipId
        ? payload
        : null;
    } catch {
      return null;
    }
  }

  async issueSession(
    tx: Prisma.TransactionClient,
    tenantId: string,
    userId: string,
    membershipId: string,
    meta: { ipAddress?: string | null; userAgent?: string | null } = {},
  ): Promise<IssuedSession> {
    const sessionExpiresAt = new Date(Date.now() + this.refreshTtlMs);
    const session = await tx.session.create({
      data: {
        tenantId,
        userId,
        membershipId,
        familyId: this.crypto.newId(),
        ipAddress: meta.ipAddress ?? null,
        userAgent: meta.userAgent ?? null,
        expiresAt: sessionExpiresAt,
      },
    });
    const refreshToken = this.crypto.generateOpaqueToken(tenantId);
    await tx.refreshToken.create({
      data: {
        tenantId,
        sessionId: session.id,
        tokenHash: sha256Hex(refreshToken),
        expiresAt: sessionExpiresAt,
      },
    });
    const accessToken = await this.signAccessToken(tenantId, userId, membershipId, session.id);
    const csrfToken = this.crypto.generateOpaqueToken();
    return { accessToken, refreshToken, csrfToken, expiresIn: this.accessTtlSeconds, sessionExpiresAt };
  }

  async rotateRefreshToken(
    tx: Prisma.TransactionClient,
    tenantId: string,
    session: Session,
  ): Promise<{ refreshToken: string; expiresAt: Date }> {
    const expiresAt = new Date(Date.now() + this.refreshTtlMs);
    const refreshToken = this.crypto.generateOpaqueToken(tenantId);
    await tx.refreshToken.create({
      data: { tenantId, sessionId: session.id, tokenHash: sha256Hex(refreshToken), expiresAt },
    });
    await tx.session.update({ where: { id: session.id }, data: { expiresAt } });
    return { refreshToken, expiresAt };
  }

  async buildAuthContext(
    tx: Prisma.TransactionClient,
    userId: string,
    tenantId: string,
    membershipId: string,
  ): Promise<AuthContext> {
    const [user, tenant, membership, membershipRoles] = await Promise.all([
      tx.user.findUnique({ where: { id: userId } }),
      tx.tenant.findUnique({ where: { id: tenantId } }),
      tx.membership.findUnique({ where: { id: membershipId } }),
      tx.membershipRole.findMany({ where: { membershipId }, select: { roleId: true } }),
    ]);
    if (!user || !tenant || !membership) {
      throw new Error("Auth context not found");
    }
    const roles = membershipRoles.length
      ? await tx.role.findMany({
          where: { id: { in: membershipRoles.map((item) => item.roleId) } },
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
          where: { id: { in: [...new Set(rolePermissions.map((item) => item.permissionId))] } },
          select: { key: true },
        })
      : [];
    return {
      user: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        phone: user.phone,
        emailVerified: Boolean(user.emailVerifiedAt),
        mfaEnabled: Boolean(user.mfaEnabled),
        locale: user.locale,
      },
      tenant: {
        id: tenant.id,
        name: tenant.name,
        slug: tenant.slug,
        timezone: tenant.timezone,
        currency: tenant.currency,
        locale: tenant.locale,
        status: tenant.status,
      },
      membership: { id: membership.id, status: membership.status, employeeId: membership.employeeId },
      roles: roles.map((role) => ({ ...role, dataScope: role.dataScope as DataScope })),
      permissions: permissions.map((permission) => permission.key),
    };
  }

  highestScope(roles: { dataScope: DataScope }[]): DataScope {
    return highestScope(roles.map((role) => role.dataScope));
  }
}
