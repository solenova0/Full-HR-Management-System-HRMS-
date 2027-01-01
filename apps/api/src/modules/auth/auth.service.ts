import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { Prisma } from "@prisma/client";
import {
  AUTH_LOCKOUT_MINUTES,
  AUTH_MAX_FAILED_LOGIN_ATTEMPTS,
  MFA_TOTP_DIGITS,
  MFA_TOTP_STEP_SECONDS,
  MFA_TOTP_WINDOW,
} from "@hrms/config";
import {
  rolePermissionMap,
  roleScopeMap,
  systemRoleSlugs,
  type PermissionId,
} from "@hrms/contracts";
import { AuditService } from "../../common/audit.service";
import { currentRequest } from "../../common/context/request-context";
import { CryptoService } from "../../common/crypto.service";
import { badRequest, conflict, forbidden, notFound, tooManyRequests, unauthorized } from "../../common/errors";
import { NumberSequenceService } from "../../common/number-sequence.service";
import { OutboxService } from "../../common/outbox.service";
import { PrismaService } from "../../common/prisma/prisma.service";
import { TenantPrismaService } from "../../common/prisma/tenant-prisma.service";
import { parseDateOnly, sha256Hex } from "../../common/utils";
import type { AuthUser } from "../../common/decorators";
import type {
  AcceptInvitationDto,
  ChangePasswordDto,
  ForgotPasswordDto,
  LoginDto,
  MfaConfirmEnrollmentDto,
  MfaEnrollmentTokenDto,
  MfaVerifyDto,
  RegisterCompanyDto,
  ResendVerificationDto,
  ResetPasswordDto,
  SelectTenantDto,
  UpdateProfileDto,
  VerifyEmailDto,
} from "../../common/dto";
import { BootstrapService } from "./bootstrap.service";
import { MfaService, type MfaEnrollment } from "./mfa.service";
import {
  hashRecoveryCode,
  normalizeRecoveryCode,
  parseRecoveryCodeHashes,
} from "./recovery-codes";
import type { AuthContext } from "./session.service";
import { SessionService } from "./session.service";
import { verifyTotp } from "./totp";
import { PlanLimitsService } from "../subscriptions/plan-limits.service";

interface MembershipLookupRow {
  user_id: string;
  tenant_id: string;
  tenant_slug: string;
  membership_id: string;
}

export interface MfaEnrollmentChallenge {
  requiresMfaEnrollment: true;
  enrollmentToken: string;
  expiresIn: number;
}

export interface AuthResult {
  accessToken: string;
  refreshToken: string;
  csrfToken: string;
  expiresIn: number;
  sessionExpiresAt: Date;
  context: AuthContext;
  employee?: { id: string; employeeNumber: string; firstName: string; lastName: string } | null;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenantPrisma: TenantPrismaService,
    private readonly session: SessionService,
    private readonly crypto: CryptoService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
    private readonly sequences: NumberSequenceService,
    private readonly bootstrap: BootstrapService,
    private readonly config: ConfigService,
    private readonly planLimits: PlanLimitsService,
    private readonly mfa: MfaService,
  ) {}

  private get isProduction(): boolean {
    return this.config.get<string>("NODE_ENV") === "production";
  }

  private get appUrl(): string {
    return this.config.get<string>("APP_URL") ?? "http://localhost:3000";
  }

  private positiveInt(value: string | undefined, fallback: number): number {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
  }

  private get maxFailedLoginAttempts(): number {
    return this.positiveInt(
      this.config.get<string>("AUTH_MAX_FAILED_LOGIN_ATTEMPTS"),
      AUTH_MAX_FAILED_LOGIN_ATTEMPTS,
    );
  }

  private get lockoutMinutes(): number {
    return this.positiveInt(this.config.get<string>("AUTH_LOCKOUT_MINUTES"), AUTH_LOCKOUT_MINUTES);
  }

  private requestMeta(): { ipAddress: string | null; userAgent: string | null } {
    const req = currentRequest();
    const forwarded = req?.headers["x-forwarded-for"];
    const ip = typeof forwarded === "string" ? forwarded.split(",")[0]?.trim() : req?.ip;
    return { ipAddress: ip ?? null, userAgent: req?.headers["user-agent"]?.slice(0, 500) ?? null };
  }

  private async lookupMemberships(email: string): Promise<MembershipLookupRow[]> {
    return this.prisma.$queryRaw<MembershipLookupRow[]>`SELECT * FROM app_lookup_memberships_by_email(${email})`;
  }

  private async completeLogin(
    userId: string,
    tenantId: string,
    membershipId: string,
    mfaMethod?: "totp" | "recovery_code",
  ): Promise<AuthResult> {
    const meta = this.requestMeta();
    return this.tenantPrisma.run(tenantId, async (tx) => {
      const [membership, account] = await Promise.all([
        tx.membership.findUnique({ where: { id: membershipId } }),
        tx.user.findUnique({ where: { id: userId } }),
      ]);
      if (!membership || membership.status !== "ACTIVE" || membership.userId !== userId) {
        throw unauthorized("MEMBERSHIP_INACTIVE", "Your membership is not active");
      }
      if (!account || account.status !== "ACTIVE") throw unauthorized("ACCOUNT_INACTIVE", "Your account is not active");
      if (!account.emailVerifiedAt) {
        throw forbidden("EMAIL_NOT_VERIFIED", "Verify your email address before signing in");
      }
      const issued = await this.session.issueSession(tx, tenantId, userId, membershipId, meta);
      await tx.user.update({ where: { id: userId }, data: { lastLoginAt: new Date() } });
      const context = await this.session.buildAuthContext(tx, userId, tenantId, membershipId);
      const employee = membership.employeeId
        ? await tx.employee.findUnique({
            where: { id: membership.employeeId },
            select: { id: true, employeeNumber: true, firstName: true, lastName: true },
          })
        : null;
      if (account.mfaEnabled) {
        await this.audit.record(tx, {
          tenantId,
          action: "auth.mfa_verified",
          entityType: "User",
          entityId: userId,
          actorUserId: userId,
          actorMembershipId: membershipId,
          metadata: { method: mfaMethod ?? "challenge" },
        });
      }
      await this.audit.record(tx, {
        tenantId,
        action: "auth.login",
        entityType: "User",
        entityId: userId,
        actorUserId: userId,
        actorMembershipId: membershipId,
      });
      return { ...issued, context, employee };
    });
  }

  private async tenantMfaRequired(tx: Prisma.TransactionClient, tenantId: string): Promise<boolean> {
    const settings = await tx.tenantSettings.findUnique({ where: { tenantId } });
    const features = (settings?.features ?? {}) as Record<string, unknown>;
    return features.requireMfa === true;
  }

  private async mfaEnrollmentChallenge(
    account: { id: string; email: string },
    tenantId: string,
    membershipId: string,
  ): Promise<MfaEnrollmentChallenge> {
    const enrollmentToken = await this.session.signMfaEnrollmentToken(account.id, account.email, tenantId, membershipId);
    return { requiresMfaEnrollment: true, enrollmentToken, expiresIn: this.session.mfaTtlSeconds };
  }

  private async assertEnrollmentContext(
    tx: Prisma.TransactionClient,
    payload: { sub: string; tenantId: string; membershipId: string },
  ) {
    const [membership, account, required] = await Promise.all([
      tx.membership.findUnique({ where: { id: payload.membershipId } }),
      tx.user.findUnique({ where: { id: payload.sub } }),
      this.tenantMfaRequired(tx, payload.tenantId),
    ]);
    if (!membership || membership.userId !== payload.sub || membership.status !== "ACTIVE") {
      throw forbidden("MEMBERSHIP_INACTIVE", "Your membership is not active");
    }
    if (!account || account.status !== "ACTIVE") {
      throw unauthorized("ACCOUNT_INACTIVE", "Your account is not active");
    }
    if (!account.emailVerifiedAt) {
      throw forbidden("EMAIL_NOT_VERIFIED", "Verify your email address before signing in");
    }
    if (!required) {
      throw forbidden("MFA_NOT_REQUIRED", "This workspace does not require two-factor authentication");
    }
    return account;
  }

  async beginRequiredMfaEnrollment(input: MfaEnrollmentTokenDto): Promise<MfaEnrollment> {
    const payload = await this.session.verifyMfaEnrollmentToken(input.enrollmentToken);
    if (!payload) {
      throw unauthorized("INVALID_MFA_ENROLLMENT_TOKEN", "MFA enrollment token is invalid or expired");
    }
    return this.tenantPrisma.run(payload.tenantId, async (tx) => {
      await this.assertEnrollmentContext(tx, payload);
      return this.mfa.enrollInTransaction(tx, {
        tenantId: payload.tenantId,
        userId: payload.sub,
        membershipId: payload.membershipId,
      });
    });
  }

  async confirmRequiredMfaEnrollment(
    input: MfaConfirmEnrollmentDto,
  ): Promise<{ recoveryCodes: string[]; auth: AuthResult }> {
    const payload = await this.session.verifyMfaEnrollmentToken(input.enrollmentToken);
    if (!payload) {
      throw unauthorized("INVALID_MFA_ENROLLMENT_TOKEN", "MFA enrollment token is invalid or expired");
    }
    const recoveryCodes = await this.tenantPrisma.run(payload.tenantId, async (tx) => {
      await this.assertEnrollmentContext(tx, payload);
      const result = await this.mfa.confirmInTransaction(
        tx,
        { tenantId: payload.tenantId, userId: payload.sub, membershipId: payload.membershipId },
        input.code,
      );
      return result.recoveryCodes;
    });
    const auth = await this.completeLogin(payload.sub, payload.tenantId, payload.membershipId, "totp");
    return { recoveryCodes, auth };
  }

  private async resolveTenantAfterAuthentication(
    account: { id: string; email: string; mfaEnabled: boolean },
    tenantSlug: string | undefined,
    mfaMethod?: "totp" | "recovery_code",
  ): Promise<
    | { requiresTenantSelection: true; tenantSelectionToken: string; tenants: { id: string; slug: string; name: string }[]; expiresIn: number }
    | MfaEnrollmentChallenge
    | AuthResult
  > {
    let rows = await this.lookupMemberships(account.email);
    if (tenantSlug) rows = rows.filter((row) => row.tenant_slug === tenantSlug);
    if (rows.length === 0) throw unauthorized("INVALID_CREDENTIALS", "Invalid email or password");
    if (rows.length > 1) {
      const tenants = await this.prisma.tenant.findMany({
        where: { id: { in: rows.map((row) => row.tenant_id) } },
        select: { id: true, slug: true, name: true },
      });
      const byId = new Map(tenants.map((tenant) => [tenant.id, tenant]));
      const tenantSelectionToken = await this.session.signTenantSelectionToken(account.id, account.email);
      return {
        requiresTenantSelection: true,
        tenantSelectionToken,
        tenants: rows
          .map((row) => byId.get(row.tenant_id))
          .filter((tenant): tenant is { id: string; slug: string; name: string } => Boolean(tenant)),
        expiresIn: 300,
      };
    }
    const chosen = rows[0];
    if (!chosen) throw unauthorized("INVALID_CREDENTIALS", "Invalid email or password");
    if (!account.mfaEnabled) {
      const required = await this.tenantPrisma.run(chosen.tenant_id, (tx) =>
        this.tenantMfaRequired(tx, chosen.tenant_id),
      );
      if (required) return this.mfaEnrollmentChallenge(account, chosen.tenant_id, chosen.membership_id);
    }
    return this.completeLogin(account.id, chosen.tenant_id, chosen.membership_id, mfaMethod);
  }

  private async verifyMfaCode(
    account: {
      id: string;
      mfaSecret: string | null;
      mfaBackupCodes: string | null;
      mfaLastUsedStep: number | null;
    },
    code: string,
  ): Promise<"totp" | "recovery_code" | null> {
    if (!account.mfaSecret) return null;
    let secret: string;
    try {
      secret = this.crypto.decrypt(account.mfaSecret);
    } catch {
      return null;
    }
    const verified = verifyTotp(secret, code, {
      stepSeconds: MFA_TOTP_STEP_SECONDS,
      digits: MFA_TOTP_DIGITS,
      window: MFA_TOTP_WINDOW,
    });
    if (verified.valid && verified.step !== undefined) {
      if (account.mfaLastUsedStep !== null && verified.step <= account.mfaLastUsedStep) return null;
      await this.prisma.user.update({
        where: { id: account.id },
        data: { mfaLastUsedStep: verified.step },
      });
      return "totp";
    }
    if (normalizeRecoveryCode(code).length >= 8) {
      const hashes = parseRecoveryCodeHashes(account.mfaBackupCodes);
      const hash = hashRecoveryCode(code);
      const index = hashes.indexOf(hash);
      if (index >= 0) {
        hashes.splice(index, 1);
        await this.prisma.user.update({
          where: { id: account.id },
          data: { mfaBackupCodes: hashes.length > 0 ? JSON.stringify(hashes) : null },
        });
        return "recovery_code";
      }
    }
    return null;
  }

  async registerCompany(input: RegisterCompanyDto): Promise<AuthResult & { verificationToken?: string }> {
    const existingTenant = await this.prisma.tenant.findUnique({ where: { slug: input.slug } });
    if (existingTenant) throw conflict("TENANT_SLUG_TAKEN", "That company slug is already in use");
    const existingUser = await this.prisma.user.findUnique({ where: { email: input.email } });
    if (existingUser) throw conflict("EMAIL_TAKEN", "An account with this email already exists");

    const passwordHash = await this.crypto.hashPassword(input.password);
    const tenantId = this.crypto.newId();
    const userId = this.crypto.newId();
    const membershipId = this.crypto.newId();
    const verificationToken = this.crypto.generateOpaqueToken(tenantId);
    const verificationHash = sha256Hex(verificationToken);
    const meta = this.requestMeta();

    const result = await this.prisma.$transaction(async (tx) => {
      const tenant = await tx.tenant.create({
        data: {
          id: tenantId,
          name: input.companyName,
          slug: input.slug,
          status: "TRIAL",
          timezone: input.timezone,
          currency: input.currency.toUpperCase(),
        },
      });
      await tx.$queryRaw`SELECT set_config('app.tenant_id', ${tenantId}, true)`;
      await tx.tenantSettings.create({ data: { tenantId } });
      const plan = await tx.plan.findFirst({ where: { isActive: true }, orderBy: { priceMonthly: "asc" } });
      if (plan) {
        await tx.subscription.create({
          data: {
            tenantId,
            planId: plan.id,
            status: "TRIAL",
            seats: Math.max(plan.employeeLimit, 25),
            billingCycle: "MONTHLY",
            currentPeriodStart: new Date(),
            currentPeriodEnd: new Date(Date.now() + 30 * 86_400_000),
          },
        });
      }
      const user = await tx.user.create({
        data: {
          id: userId,
          email: input.email,
          passwordHash,
          firstName: input.firstName,
          lastName: input.lastName,
          status: "ACTIVE",
        },
      });
      const membership = await tx.membership.create({
        data: { id: membershipId, tenantId, userId, status: "ACTIVE" },
      });

      const permissions = await tx.permission.findMany({ select: { id: true, key: true } });
      const permissionByKey = new Map(permissions.map((permission) => [permission.key, permission.id]));
      const rolesBySlug = new Map<string, { id: string }>();
      for (const slug of systemRoleSlugs) {
        const role = await tx.role.create({
          data: {
            tenantId,
            name: slug
              .split("_")
              .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
              .join(" "),
            slug,
            description: `System ${slug} role`,
            dataScope: roleScopeMap[slug],
            isSystem: true,
          },
        });
        rolesBySlug.set(slug, role);
        const keys = rolePermissionMap[slug] as PermissionId[];
        const rolePermissionRows = keys
          .map((key) => permissionByKey.get(key))
          .filter((id): id is string => Boolean(id))
          .map((permissionId) => ({ tenantId, roleId: role.id, permissionId }));
        if (rolePermissionRows.length > 0) {
          await tx.rolePermission.createMany({ data: rolePermissionRows, skipDuplicates: true });
        }
      }
      const ownerRole = rolesBySlug.get("owner");
      if (ownerRole) {
        await tx.membershipRole.create({ data: { tenantId, membershipId, roleId: ownerRole.id } });
      }

      const defaults = await this.bootstrap.seedTenantDefaults(tx, tenantId, { timezone: input.timezone });
      const employeeNumber = await this.sequences.next(tx, tenantId, "employee", "EMP-", 4);
      const employee = await tx.employee.create({
        data: {
          tenantId,
          employeeNumber,
          firstName: input.firstName,
          lastName: input.lastName,
          email: input.email,
          departmentId: defaults.departmentId,
          locationId: defaults.locationId,
          workScheduleId: defaults.scheduleId,
          employmentType: "FULL_TIME",
          hireDate: parseDateOnly(new Date().toISOString().slice(0, 10)),
          status: "ACTIVE",
          userId,
        },
      });
      await tx.employmentHistory.create({
        data: {
          tenantId,
          employeeId: employee.id,
          changeType: "HIRE",
          effectiveDate: employee.hireDate,
          after: { status: "ACTIVE", employeeNumber },
          note: "Owner account created during company registration",
          createdByUserId: user.id,
        },
      });
      await tx.membership.update({ where: { id: membership.id }, data: { employeeId: employee.id } });

      await tx.verificationToken.create({
        data: {
          tenantId,
          userId,
          type: "EMAIL_VERIFICATION",
          tokenHash: verificationHash,
          expiresAt: new Date(Date.now() + 24 * 3_600_000),
        },
      });
      const verifyLink = `${this.appUrl}/verify-email?token=${verificationToken}`;
      await this.outbox.emit(tx, {
        tenantId,
        aggregateType: "user",
        aggregateId: user.id,
        eventType: "EMAIL_SEND",
        payload: {
          to: user.email,
          subject: "Verify your HRMS account",
          text: `Welcome to HRMS. Verify your email address: ${verifyLink}`,
        },
      });
      const issued = await this.session.issueSession(tx, tenantId, user.id, membership.id, meta);
      await this.audit.record(tx, {
        tenantId,
        action: "tenant.created",
        entityType: "Tenant",
        entityId: tenant.id,
        actorUserId: user.id,
        actorMembershipId: membership.id,
        after: { name: tenant.name, slug: tenant.slug, timezone: tenant.timezone, currency: tenant.currency },
      });
      await this.audit.record(tx, {
        tenantId,
        action: "auth.register",
        entityType: "User",
        entityId: user.id,
        actorUserId: user.id,
        actorMembershipId: membership.id,
        after: { email: user.email, firstName: user.firstName, lastName: user.lastName },
      });
      const context = await this.session.buildAuthContext(tx, user.id, tenantId, membership.id);
      return {
        ...issued,
        context,
        employee: { id: employee.id, employeeNumber: employee.employeeNumber, firstName: employee.firstName, lastName: employee.lastName },
      };
    });

    return {
      ...result,
      verificationToken: this.isProduction ? undefined : verificationToken,
    };
  }

  async login(input: LoginDto): Promise<
    | { requiresMfa: true; mfaToken: string; expiresIn: number }
    | { requiresTenantSelection: true; tenantSelectionToken: string; tenants: { id: string; slug: string; name: string }[]; expiresIn: number }
    | MfaEnrollmentChallenge
    | AuthResult
  > {
    const account = await this.prisma.user.findUnique({ where: { email: input.email } });
    if (!account || account.status !== "ACTIVE") {
      throw unauthorized("INVALID_CREDENTIALS", "Invalid email or password");
    }
    const now = new Date();
    if (account.lockedUntil && account.lockedUntil.getTime() > now.getTime()) {
      const retryMinutes = Math.max(1, Math.ceil((account.lockedUntil.getTime() - now.getTime()) / 60_000));
      throw tooManyRequests(
        "ACCOUNT_LOCKED",
        `Too many failed sign-in attempts. Try again in ${retryMinutes} minute${retryMinutes === 1 ? "" : "s"}.`,
      );
    }
    const valid = await this.crypto.verifyPassword(account.passwordHash, input.password);
    if (!valid) {
      const attempts = (account.lockedUntil ? 0 : account.failedLoginAttempts) + 1;
      const shouldLock = attempts >= this.maxFailedLoginAttempts;
      await this.prisma.user.update({
        where: { id: account.id },
        data: {
          failedLoginAttempts: attempts,
          lockedUntil: shouldLock ? new Date(now.getTime() + this.lockoutMinutes * 60_000) : null,
        },
      });
      if (shouldLock) {
        throw tooManyRequests(
          "ACCOUNT_LOCKED",
          `Too many failed sign-in attempts. Account locked for ${this.lockoutMinutes} minute${this.lockoutMinutes === 1 ? "" : "s"}.`,
        );
      }
      throw unauthorized("INVALID_CREDENTIALS", "Invalid email or password");
    }
    if (account.failedLoginAttempts !== 0 || account.lockedUntil) {
      await this.prisma.user.update({
        where: { id: account.id },
        data: { failedLoginAttempts: 0, lockedUntil: null },
      });
    }
    if (!account.emailVerifiedAt) {
      throw forbidden("EMAIL_NOT_VERIFIED", "Verify your email address before signing in");
    }
    if (account.mfaEnabled) {
      const mfaToken = await this.session.signMfaChallengeToken(account.id, account.email, input.tenantSlug);
      return { requiresMfa: true, mfaToken, expiresIn: this.session.mfaTtlSeconds };
    }
    return this.resolveTenantAfterAuthentication(account, input.tenantSlug);
  }

  async verifyMfa(input: MfaVerifyDto): Promise<
    | { requiresTenantSelection: true; tenantSelectionToken: string; tenants: { id: string; slug: string; name: string }[]; expiresIn: number }
    | MfaEnrollmentChallenge
    | AuthResult
  > {
    const payload = await this.session.verifyMfaChallengeToken(input.mfaToken);
    if (!payload) throw unauthorized("INVALID_MFA_TOKEN", "MFA challenge is invalid or expired");
    const account = await this.prisma.user.findUnique({ where: { id: payload.sub } });
    if (!account || account.status !== "ACTIVE") {
      throw unauthorized("INVALID_MFA_TOKEN", "MFA challenge is invalid or expired");
    }
    if (!account.emailVerifiedAt) {
      throw forbidden("EMAIL_NOT_VERIFIED", "Verify your email address before signing in");
    }
    const now = new Date();
    if (account.lockedUntil && account.lockedUntil.getTime() > now.getTime()) {
      const retryMinutes = Math.max(1, Math.ceil((account.lockedUntil.getTime() - now.getTime()) / 60_000));
      throw tooManyRequests(
        "ACCOUNT_LOCKED",
        `Too many failed sign-in attempts. Try again in ${retryMinutes} minute${retryMinutes === 1 ? "" : "s"}.`,
      );
    }
    if (!account.mfaEnabled) throw unauthorized("INVALID_MFA_TOKEN", "MFA challenge is invalid or expired");
    const method = await this.verifyMfaCode(account, input.code);
    if (!method) {
      const attempts = (account.lockedUntil ? 0 : account.failedLoginAttempts) + 1;
      const shouldLock = attempts >= this.maxFailedLoginAttempts;
      await this.prisma.user.update({
        where: { id: account.id },
        data: {
          failedLoginAttempts: attempts,
          lockedUntil: shouldLock ? new Date(now.getTime() + this.lockoutMinutes * 60_000) : null,
        },
      });
      if (shouldLock) {
        throw tooManyRequests(
          "ACCOUNT_LOCKED",
          `Too many failed sign-in attempts. Account locked for ${this.lockoutMinutes} minute${this.lockoutMinutes === 1 ? "" : "s"}.`,
        );
      }
      throw unauthorized("INVALID_MFA_CODE", "The authenticator code is invalid");
    }
    if (account.failedLoginAttempts !== 0 || account.lockedUntil) {
      await this.prisma.user.update({
        where: { id: account.id },
        data: { failedLoginAttempts: 0, lockedUntil: null },
      });
    }
    return this.resolveTenantAfterAuthentication(account, input.tenantSlug ?? payload.tenantSlug, method);
  }

  async selectTenant(input: SelectTenantDto): Promise<AuthResult | MfaEnrollmentChallenge> {
    const payload = await this.session.verifyTenantSelectionToken(input.tenantSelectionToken);
    if (!payload) throw unauthorized("INVALID_SELECTION_TOKEN", "Tenant selection has expired");
    const rows = await this.lookupMemberships(payload.email);
    const chosen = rows.find((row) => row.tenant_id === input.tenantId && row.user_id === payload.sub);
    if (!chosen) throw forbidden("TENANT_ACCESS_DENIED", "You do not have access to that company");
    const account = await this.prisma.user.findUnique({ where: { id: payload.sub } });
    if (!account || account.status !== "ACTIVE") throw unauthorized("ACCOUNT_INACTIVE", "Your account is not active");
    if (!account.mfaEnabled) {
      const required = await this.tenantPrisma.run(chosen.tenant_id, (tx) =>
        this.tenantMfaRequired(tx, chosen.tenant_id),
      );
      if (required) return this.mfaEnrollmentChallenge(account, chosen.tenant_id, chosen.membership_id);
    }
    return this.completeLogin(payload.sub, chosen.tenant_id, chosen.membership_id);
  }

  async refresh(refreshToken: string): Promise<Omit<AuthResult, "csrfToken"> & { csrfToken: string | null }> {
    const tenantId = this.crypto.tenantIdFromToken(refreshToken);
    if (!tenantId) throw unauthorized("INVALID_REFRESH_TOKEN", "Refresh token is invalid");
    const tokenHash = sha256Hex(refreshToken);
    const result = await this.tenantPrisma.run(tenantId, async (tx) => {
      const stored = await tx.refreshToken.findUnique({ where: { tokenHash } });
      if (!stored) throw unauthorized("INVALID_REFRESH_TOKEN", "Refresh token is invalid");
      if (stored.tenantId !== tenantId) throw unauthorized("INVALID_REFRESH_TOKEN", "Refresh token is invalid");
      const session = await tx.session.findUnique({ where: { id: stored.sessionId } });
      if (!session) throw unauthorized("INVALID_REFRESH_TOKEN", "Refresh token is invalid");
      if (stored.usedAt) {
        const now = new Date();
        await tx.session.updateMany({ where: { id: session.id, revokedAt: null }, data: { revokedAt: now } });
        await tx.refreshToken.updateMany({ where: { sessionId: session.id, revokedAt: null }, data: { revokedAt: now } });
        await this.audit.record(tx, {
          tenantId,
          action: "auth.refresh_reuse_detected",
          entityType: "Session",
          entityId: session.id,
          actorUserId: session.userId,
          actorMembershipId: session.membershipId,
        });
        return { reused: true as const };
      }
      if (stored.revokedAt || stored.expiresAt.getTime() <= Date.now()) {
        throw unauthorized("INVALID_REFRESH_TOKEN", "Refresh token has expired");
      }
      if (session.revokedAt || session.expiresAt.getTime() <= Date.now()) {
        throw unauthorized("SESSION_EXPIRED", "Your session has expired");
      }
      const membership = await tx.membership.findUnique({ where: { id: session.membershipId } });
      if (!membership || membership.status !== "ACTIVE") throw unauthorized("MEMBERSHIP_INACTIVE", "Your membership is not active");
      const account = await tx.user.findUnique({ where: { id: session.userId } });
      if (!account || account.status !== "ACTIVE") throw unauthorized("ACCOUNT_INACTIVE", "Your account is not active");
      if (!account.mfaEnabled && (await this.tenantMfaRequired(tx, tenantId))) {
        throw forbidden("MFA_ENROLLMENT_REQUIRED", "This workspace requires two-factor authentication");
      }
      await tx.refreshToken.update({ where: { id: stored.id }, data: { usedAt: new Date() } });
      const rotated = await this.session.rotateRefreshToken(tx, tenantId, session);
      const accessToken = await this.session.signAccessToken(tenantId, session.userId, session.membershipId, session.id);
      const context = await this.session.buildAuthContext(tx, session.userId, tenantId, session.membershipId);
      const employee = membership.employeeId
        ? await tx.employee.findUnique({
            where: { id: membership.employeeId },
            select: { id: true, employeeNumber: true, firstName: true, lastName: true },
          })
        : null;
      return {
        reused: false as const,
        accessToken,
        refreshToken: rotated.refreshToken,
        expiresIn: this.session.accessTtlSeconds,
        sessionExpiresAt: rotated.expiresAt,
        context,
        employee,
      };
    });
    if (result.reused) {
      throw unauthorized("REFRESH_TOKEN_REUSED", "Session revoked due to refresh token reuse");
    }
    return { ...result, csrfToken: null };
  }

  async logout(refreshToken: string | null): Promise<{ loggedOut: true }> {
    if (!refreshToken) return { loggedOut: true };
    const tenantId = this.crypto.tenantIdFromToken(refreshToken);
    if (!tenantId) return { loggedOut: true };
    const tokenHash = sha256Hex(refreshToken);
    await this.tenantPrisma.run(tenantId, async (tx) => {
      const stored = await tx.refreshToken.findUnique({ where: { tokenHash } });
      if (!stored) return;
      const session = await tx.session.findUnique({ where: { id: stored.sessionId } });
      await tx.refreshToken.updateMany({ where: { sessionId: stored.sessionId, revokedAt: null }, data: { revokedAt: new Date() } });
      if (session && !session.revokedAt) {
        await tx.session.update({ where: { id: session.id }, data: { revokedAt: new Date() } });
        await this.audit.record(tx, {
          tenantId,
          action: "auth.logout",
          entityType: "Session",
          entityId: session.id,
          actorUserId: session.userId,
          actorMembershipId: session.membershipId,
        });
      }
    });
    return { loggedOut: true };
  }

  async listSessions(user: AuthUser) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const sessions = await tx.session.findMany({
        where: { tenantId: user.tenantId, userId: user.userId, revokedAt: null, expiresAt: { gt: new Date() } },
        orderBy: { createdAt: "desc" },
        select: { id: true, ipAddress: true, userAgent: true, createdAt: true, expiresAt: true },
      });
      return sessions.map((session) => ({ ...session, current: session.id === user.sessionId }));
    });
  }

  async revokeSession(user: AuthUser, sessionId: string): Promise<{ revoked: true }> {
    if (sessionId === user.sessionId) {
      throw badRequest("CANNOT_REVOKE_CURRENT_SESSION", "Use sign out to end the current session");
    }
    await this.tenantPrisma.run(user.tenantId, async (tx) => {
      const existing = await tx.session.findFirst({
        where: { id: sessionId, tenantId: user.tenantId, userId: user.userId },
      });
      if (!existing || existing.revokedAt || existing.expiresAt.getTime() <= Date.now()) {
        throw notFound("SESSION_NOT_FOUND", "Session not found");
      }
      const now = new Date();
      await tx.session.update({ where: { id: sessionId }, data: { revokedAt: now } });
      await tx.refreshToken.updateMany({ where: { sessionId, revokedAt: null }, data: { revokedAt: now } });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "auth.session_revoked",
        entityType: "Session",
        entityId: sessionId,
        actorUserId: user.userId,
        actorMembershipId: user.membershipId,
      });
    });
    return { revoked: true };
  }

  async revokeOtherSessions(user: AuthUser): Promise<{ revoked: number }> {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const now = new Date();
      const sessions = await tx.session.findMany({
        where: {
          tenantId: user.tenantId,
          userId: user.userId,
          id: { not: user.sessionId },
          revokedAt: null,
          expiresAt: { gt: now },
        },
        select: { id: true },
      });
      const ids = sessions.map((session) => session.id);
      if (ids.length === 0) return { revoked: 0 };
      await tx.session.updateMany({ where: { id: { in: ids }, revokedAt: null }, data: { revokedAt: now } });
      await tx.refreshToken.updateMany({
        where: { sessionId: { in: ids }, revokedAt: null },
        data: { revokedAt: now },
      });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "auth.other_sessions_revoked",
        entityType: "User",
        entityId: user.userId,
        actorUserId: user.userId,
        actorMembershipId: user.membershipId,
        after: { revokedSessions: ids.length },
      });
      return { revoked: ids.length };
    });
  }

  async verifyEmail(input: VerifyEmailDto): Promise<{ verified: true }> {
    const tenantId = this.crypto.tenantIdFromToken(input.token);
    if (!tenantId) throw badRequest("INVALID_TOKEN", "Verification token is invalid");
    const tokenHash = sha256Hex(input.token);
    await this.tenantPrisma.run(tenantId, async (tx) => {
      const token = await tx.verificationToken.findUnique({ where: { tokenHash } });
      if (!token || token.type !== "EMAIL_VERIFICATION" || token.usedAt || token.expiresAt.getTime() <= Date.now()) {
        throw badRequest("INVALID_TOKEN", "Verification token is invalid or expired");
      }
      const now = new Date();
      await tx.verificationToken.update({ where: { id: token.id }, data: { usedAt: now } });
      await tx.user.update({
        where: { id: token.userId },
        data: { emailVerifiedAt: now, failedLoginAttempts: 0, lockedUntil: null },
      });
      await this.audit.record(tx, {
        tenantId,
        action: "auth.email_verified",
        entityType: "User",
        entityId: token.userId,
        actorUserId: token.userId,
      });
    });
    return { verified: true };
  }

  async forgotPassword(input: ForgotPasswordDto): Promise<{ sent: true; resetToken?: string }> {
    const account = await this.prisma.user.findUnique({ where: { email: input.email } });
    if (!account || account.status !== "ACTIVE") return { sent: true };
    const rows = await this.lookupMemberships(account.email);
    const chosen = rows[0];
    if (!chosen) return { sent: true };
    const token = this.crypto.generateOpaqueToken(chosen.tenant_id);
    const tokenHash = sha256Hex(token);
    await this.tenantPrisma.run(chosen.tenant_id, async (tx) => {
      await tx.verificationToken.updateMany({
        where: { userId: account.id, type: "PASSWORD_RESET", usedAt: null },
        data: { usedAt: new Date() },
      });
      await tx.verificationToken.create({
        data: {
          tenantId: chosen.tenant_id,
          userId: account.id,
          type: "PASSWORD_RESET",
          tokenHash,
          expiresAt: new Date(Date.now() + 3_600_000),
        },
      });
      const link = `${this.appUrl}/reset-password?token=${token}`;
      await this.outbox.emit(tx, {
        tenantId: chosen.tenant_id,
        aggregateType: "user",
        aggregateId: account.id,
        eventType: "EMAIL_SEND",
        payload: {
          to: account.email,
          subject: "Reset your HRMS password",
          text: `Use this link within one hour to reset your password: ${link}`,
        },
      });
      await this.audit.record(tx, {
        tenantId: chosen.tenant_id,
        action: "auth.password_reset_requested",
        entityType: "User",
        entityId: account.id,
        actorUserId: account.id,
      });
    });
    return { sent: true, resetToken: this.isProduction ? undefined : token };
  }

  async resendVerification(input: ResendVerificationDto): Promise<{ sent: true; verificationToken?: string }> {
    const account = await this.prisma.user.findUnique({ where: { email: input.email } });
    if (!account || account.status !== "ACTIVE" || account.emailVerifiedAt) return { sent: true };
    const rows = await this.lookupMemberships(account.email);
    const chosen = rows[0];
    if (!chosen) return { sent: true };
    const token = this.crypto.generateOpaqueToken(chosen.tenant_id);
    const tokenHash = sha256Hex(token);
    await this.tenantPrisma.run(chosen.tenant_id, async (tx) => {
      await tx.verificationToken.updateMany({
        where: { userId: account.id, type: "EMAIL_VERIFICATION", usedAt: null },
        data: { usedAt: new Date() },
      });
      await tx.verificationToken.create({
        data: {
          tenantId: chosen.tenant_id,
          userId: account.id,
          type: "EMAIL_VERIFICATION",
          tokenHash,
          expiresAt: new Date(Date.now() + 86_400_000),
        },
      });
      const link = `${this.appUrl}/verify-email?token=${token}`;
      await this.outbox.emit(tx, {
        tenantId: chosen.tenant_id,
        aggregateType: "user",
        aggregateId: account.id,
        eventType: "EMAIL_SEND",
        payload: {
          to: account.email,
          subject: "Verify your HRMS account",
          text: `Verify your email address: ${link}`,
        },
      });
      await this.audit.record(tx, {
        tenantId: chosen.tenant_id,
        action: "auth.verification_requested",
        entityType: "User",
        entityId: account.id,
        actorUserId: account.id,
      });
    });
    return { sent: true, verificationToken: this.isProduction ? undefined : token };
  }

  async resetPassword(input: ResetPasswordDto): Promise<{ reset: true }> {
    const tenantId = this.crypto.tenantIdFromToken(input.token);
    if (!tenantId) throw badRequest("INVALID_TOKEN", "Reset token is invalid");
    const tokenHash = sha256Hex(input.token);
    const passwordHash = await this.crypto.hashPassword(input.password);
    await this.tenantPrisma.run(tenantId, async (tx) => {
      const token = await tx.verificationToken.findUnique({ where: { tokenHash } });
      if (!token || token.type !== "PASSWORD_RESET" || token.usedAt || token.expiresAt.getTime() <= Date.now()) {
        throw badRequest("INVALID_TOKEN", "Reset token is invalid or expired");
      }
      const now = new Date();
      await tx.verificationToken.update({ where: { id: token.id }, data: { usedAt: now } });
      await tx.user.update({
        where: { id: token.userId },
        data: { passwordHash, failedLoginAttempts: 0, lockedUntil: null },
      });
      const sessions = await tx.session.findMany({
        where: { userId: token.userId, tenantId, revokedAt: null },
        select: { id: true },
      });
      if (sessions.length > 0) {
        const ids = sessions.map((session) => session.id);
        await tx.session.updateMany({ where: { id: { in: ids } }, data: { revokedAt: now } });
        await tx.refreshToken.updateMany({ where: { sessionId: { in: ids }, revokedAt: null }, data: { revokedAt: now } });
      }
      await this.audit.record(tx, {
        tenantId,
        action: "auth.password_reset",
        entityType: "User",
        entityId: token.userId,
        actorUserId: token.userId,
      });
    });
    return { reset: true };
  }

  async changePassword(user: AuthUser, input: ChangePasswordDto): Promise<{ changed: true }> {
    const account = await this.prisma.user.findUnique({ where: { id: user.userId } });
    if (!account) throw unauthorized("INVALID_TOKEN");
    const valid = await this.crypto.verifyPassword(account.passwordHash, input.currentPassword);
    if (!valid) throw badRequest("INVALID_PASSWORD", "Current password is incorrect");
    const passwordHash = await this.crypto.hashPassword(input.newPassword);
    await this.tenantPrisma.run(user.tenantId, async (tx) => {
      await tx.user.update({ where: { id: user.userId }, data: { passwordHash } });
      const others = await tx.session.findMany({
        where: { userId: user.userId, tenantId: user.tenantId, revokedAt: null, id: { not: user.sessionId } },
        select: { id: true },
      });
      if (others.length > 0) {
        const ids = others.map((session) => session.id);
        await tx.session.updateMany({ where: { id: { in: ids } }, data: { revokedAt: new Date() } });
        await tx.refreshToken.updateMany({ where: { sessionId: { in: ids }, revokedAt: null }, data: { revokedAt: new Date() } });
      }
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "auth.password_changed",
        entityType: "User",
        entityId: user.userId,
      });
    });
    return { changed: true };
  }

  async me(user: AuthUser): Promise<AuthContext & { employee: unknown }> {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const context = await this.session.buildAuthContext(tx, user.userId, user.tenantId, user.membershipId);
      const membership = await tx.membership.findUnique({ where: { id: user.membershipId } });
      const employee = membership?.employeeId
        ? await tx.employee.findUnique({
            where: { id: membership.employeeId },
            select: {
              id: true,
              employeeNumber: true,
              firstName: true,
              lastName: true,
              email: true,
              departmentId: true,
              positionId: true,
              locationId: true,
              managerEmployeeId: true,
              hireDate: true,
              status: true,
            },
          })
        : null;
      return { ...context, employee };
    });
  }

  async updateProfile(user: AuthUser, input: UpdateProfileDto): Promise<{ updated: true }> {
    await this.tenantPrisma.run(user.tenantId, async (tx) => {
      const before = await tx.user.findUnique({ where: { id: user.userId } });
      const updated = await tx.user.update({
        where: { id: user.userId },
        data: {
          firstName: input.firstName,
          lastName: input.lastName,
          phone: input.phone,
          locale: input.locale,
        },
        select: { id: true, firstName: true, lastName: true, phone: true, locale: true },
      });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "auth.profile_updated",
        entityType: "User",
        entityId: user.userId,
        before: before ? { firstName: before.firstName, lastName: before.lastName, phone: before.phone, locale: before.locale } : undefined,
        after: updated,
      });
    });
    return { updated: true };
  }

  async acceptInvitation(input: AcceptInvitationDto): Promise<AuthResult> {
    const tenantId = this.crypto.tenantIdFromToken(input.token);
    if (!tenantId) throw badRequest("INVALID_INVITATION", "Invitation token is invalid");
    const tokenHash = sha256Hex(input.token);
    const passwordHash = await this.crypto.hashPassword(input.password);
    const meta = this.requestMeta();

    return this.tenantPrisma.run(tenantId, async (tx) => {
      const invitation = await tx.invitation.findUnique({ where: { tokenHash } });
      if (
        !invitation ||
        invitation.tenantId !== tenantId ||
        invitation.status !== "PENDING" ||
        invitation.expiresAt.getTime() <= Date.now()
      ) {
        throw badRequest("INVALID_INVITATION", "Invitation is invalid or has expired");
      }
      const role = await tx.role.findUnique({ where: { id: invitation.roleId } });
      if (!role || role.tenantId !== tenantId) throw badRequest("INVALID_INVITATION", "Invitation role is invalid");

      let account = await tx.user.findUnique({ where: { email: invitation.email } });
      const isNewUser = !account;
      if (!account) {
        account = await tx.user.create({
          data: {
            email: invitation.email,
            passwordHash,
            firstName: input.firstName,
            lastName: input.lastName,
            status: "ACTIVE",
            emailVerifiedAt: new Date(),
          },
        });
      } else if (account.status !== "ACTIVE") {
        throw forbidden("ACCOUNT_INACTIVE", "Your account is not active");
      }

      let membership = await tx.membership.findUnique({
        where: { tenantId_userId: { tenantId, userId: account.id } },
      });
      if (membership && membership.status === "ACTIVE") {
        throw conflict("ALREADY_MEMBER", "You are already a member of this company");
      }
      await this.planLimits.assertCanAddMember(tx, tenantId);
      if (membership) {
        membership = await tx.membership.update({
          where: { id: membership.id },
          data: { status: "ACTIVE" },
        });
      } else {
        membership = await tx.membership.create({
          data: { tenantId, userId: account.id, status: "ACTIVE" },
        });
      }

      let employeeId = membership.employeeId;
      if (!employeeId) {
        let employee = await tx.employee.findFirst({
          where: { tenantId, email: { equals: invitation.email, mode: "insensitive" }, deletedAt: null },
        });
        if (!employee) {
          await this.planLimits.assertCanAddEmployee(tx, tenantId);
          const defaults = await tx.workSchedule.findFirst({
            where: { tenantId },
            orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
          });
          const location = await tx.location.findFirst({ where: { tenantId }, orderBy: { createdAt: "asc" } });
          const department = await tx.department.findFirst({ where: { tenantId }, orderBy: { createdAt: "asc" } });
          const employeeNumber = await this.sequences.next(tx, tenantId, "employee", "EMP-", 4);
          employee = await tx.employee.create({
            data: {
              tenantId,
              employeeNumber,
              firstName: input.firstName,
              lastName: input.lastName,
              email: invitation.email,
              departmentId: department?.id ?? null,
              locationId: location?.id ?? null,
              workScheduleId: defaults?.id ?? null,
              employmentType: "FULL_TIME",
              hireDate: parseDateOnly(new Date().toISOString().slice(0, 10)),
              status: "ACTIVE",
              userId: account.id,
            },
          });
          await tx.employmentHistory.create({
            data: {
              tenantId,
              employeeId: employee.id,
              changeType: "HIRE",
              effectiveDate: employee.hireDate,
              after: { status: "ACTIVE", employeeNumber, source: "invitation" },
              note: "Employee created from invitation acceptance",
              createdByUserId: account.id,
            },
          });
        } else if (!employee.userId) {
          employee = await tx.employee.update({ where: { id: employee.id }, data: { userId: account.id } });
        }
        employeeId = employee.id;
        await tx.membership.update({ where: { id: membership.id }, data: { employeeId } });
      }

      await tx.membershipRole.upsert({
        where: { membershipId_roleId: { membershipId: membership.id, roleId: role.id } },
        update: {},
        create: { tenantId, membershipId: membership.id, roleId: role.id },
      });
      await tx.invitation.update({
        where: { id: invitation.id },
        data: { status: "ACCEPTED", acceptedAt: new Date() },
      });
      if (isNewUser) {
        await tx.user.update({ where: { id: account.id }, data: { firstName: input.firstName, lastName: input.lastName } });
      }
      const issued = await this.session.issueSession(tx, tenantId, account.id, membership.id, meta);
      const context = await this.session.buildAuthContext(tx, account.id, tenantId, membership.id);
      await this.audit.record(tx, {
        tenantId,
        action: "auth.invitation_accepted",
        entityType: "Membership",
        entityId: membership.id,
        actorUserId: account.id,
        actorMembershipId: membership.id,
        after: { roleId: role.id, email: account.email },
      });
      const employeeSummary = employeeId
        ? await tx.employee.findUnique({
            where: { id: employeeId },
            select: { id: true, employeeNumber: true, firstName: true, lastName: true },
          })
        : null;
      return {
        ...issued,
        context,
        employee: employeeSummary,
      };
    });
  }
}
