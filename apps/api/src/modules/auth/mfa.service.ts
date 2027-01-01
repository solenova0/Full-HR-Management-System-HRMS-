import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { Prisma, User } from "@prisma/client";
import {
  MFA_ENROLLMENT_TTL_MINUTES,
  MFA_ISSUER,
  MFA_RECOVERY_CODE_COUNT,
  MFA_TOTP_DIGITS,
  MFA_TOTP_STEP_SECONDS,
  MFA_TOTP_WINDOW,
} from "@hrms/config";
import { AuditService } from "../../common/audit.service";
import { CryptoService } from "../../common/crypto.service";
import type { AuthUser } from "../../common/decorators";
import type { MfaConfirmDto, MfaDisableDto, MfaRegenerateRecoveryCodesDto } from "../../common/dto";
import { badRequest, conflict, unauthorized } from "../../common/errors";
import { TenantPrismaService } from "../../common/prisma/tenant-prisma.service";
import {
  generateRecoveryCodes,
  hashRecoveryCode,
  normalizeRecoveryCode,
  parseRecoveryCodeHashes,
  remainingRecoveryCodes,
} from "./recovery-codes";
import { buildOtpAuthUrl, generateBase32Secret, verifyTotp } from "./totp";

export interface MfaEnrollment {
  secret: string;
  otpauthUrl: string;
  expiresAt: Date;
  issuer: string;
}

export interface MfaStatus {
  enabled: boolean;
  pending: boolean;
  enabledAt: Date | null;
  recoveryCodesRemaining: number;
  tenantRequired: boolean;
}

export interface MfaActor {
  tenantId: string;
  userId: string;
  membershipId: string;
}

export interface MfaVerificationResult {
  method: "totp" | "recovery_code";
}

@Injectable()
export class MfaService {
  constructor(
    private readonly tenantPrisma: TenantPrismaService,
    private readonly crypto: CryptoService,
    private readonly audit: AuditService,
    private readonly config: ConfigService,
  ) {}

  private positiveInt(value: string | undefined, fallback: number): number {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
  }

  private get issuer(): string {
    return this.config.get<string>("MFA_ISSUER") || MFA_ISSUER;
  }

  private get enrollmentTtlMinutes(): number {
    return this.positiveInt(
      this.config.get<string>("MFA_ENROLLMENT_TTL_MINUTES"),
      MFA_ENROLLMENT_TTL_MINUTES,
    );
  }

  private decryptSecret(payload: string | null): string | null {
    if (!payload) return null;
    try {
      return this.crypto.decrypt(payload);
    } catch {
      return null;
    }
  }

  private async accountFor(tx: Prisma.TransactionClient, userId: string): Promise<User> {
    const account = await tx.user.findUnique({ where: { id: userId } });
    if (!account) throw unauthorized("INVALID_TOKEN");
    return account;
  }

  async status(user: AuthUser): Promise<MfaStatus> {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const [account, settings] = await Promise.all([
        this.accountFor(tx, user.userId),
        tx.tenantSettings.findUnique({ where: { tenantId: user.tenantId } }),
      ]);
      const pending = Boolean(
        account.mfaPendingSecret &&
          account.mfaPendingExpiresAt &&
          account.mfaPendingExpiresAt.getTime() > Date.now(),
      );
      const features = (settings?.features ?? {}) as Record<string, unknown>;
      return {
        enabled: account.mfaEnabled,
        pending,
        enabledAt: account.mfaEnabledAt,
        recoveryCodesRemaining: remainingRecoveryCodes(account.mfaBackupCodes),
        tenantRequired: features.requireMfa === true,
      };
    });
  }

  async enroll(user: AuthUser): Promise<MfaEnrollment> {
    return this.tenantPrisma.run(user.tenantId, (tx) =>
      this.enrollInTransaction(tx, { tenantId: user.tenantId, userId: user.userId, membershipId: user.membershipId }),
    );
  }

  async enrollInTransaction(tx: Prisma.TransactionClient, actor: MfaActor): Promise<MfaEnrollment> {
    const account = await this.accountFor(tx, actor.userId);
    if (account.mfaEnabled) {
      throw conflict("MFA_ALREADY_ENABLED", "Two-factor authentication is already enabled");
    }
    const secret = generateBase32Secret();
    const expiresAt = new Date(Date.now() + this.enrollmentTtlMinutes * 60_000);
    await tx.user.update({
      where: { id: actor.userId },
      data: {
        mfaPendingSecret: this.crypto.encrypt(secret),
        mfaPendingExpiresAt: expiresAt,
      },
    });
    await this.audit.record(tx, {
      tenantId: actor.tenantId,
      action: "auth.mfa_enrollment_started",
      entityType: "User",
      entityId: actor.userId,
      actorUserId: actor.userId,
      actorMembershipId: actor.membershipId,
    });
    return {
      secret,
      otpauthUrl: buildOtpAuthUrl(secret, account.email, this.issuer, MFA_TOTP_STEP_SECONDS, MFA_TOTP_DIGITS),
      expiresAt,
      issuer: this.issuer,
    };
  }

  async confirm(user: AuthUser, input: MfaConfirmDto): Promise<{ enabled: true; recoveryCodes: string[] }> {
    return this.tenantPrisma.run(user.tenantId, (tx) =>
      this.confirmInTransaction(
        tx,
        { tenantId: user.tenantId, userId: user.userId, membershipId: user.membershipId },
        input.code,
      ),
    );
  }

  async confirmInTransaction(
    tx: Prisma.TransactionClient,
    actor: MfaActor,
    code: string,
  ): Promise<{ enabled: true; recoveryCodes: string[] }> {
    const account = await this.accountFor(tx, actor.userId);
    if (account.mfaEnabled) {
      throw conflict("MFA_ALREADY_ENABLED", "Two-factor authentication is already enabled");
    }
    if (
      !account.mfaPendingSecret ||
      !account.mfaPendingExpiresAt ||
      account.mfaPendingExpiresAt.getTime() <= Date.now()
    ) {
      throw badRequest("MFA_ENROLLMENT_EXPIRED", "Start enrollment again to get a new authenticator secret");
    }
    const secret = this.decryptSecret(account.mfaPendingSecret);
    if (!secret) {
      throw badRequest("MFA_ENROLLMENT_INVALID", "Start enrollment again to get a new authenticator secret");
    }
    const verified = verifyTotp(secret, code, {
      stepSeconds: MFA_TOTP_STEP_SECONDS,
      digits: MFA_TOTP_DIGITS,
      window: MFA_TOTP_WINDOW,
    });
    if (!verified.valid || verified.step === undefined) {
      throw badRequest("INVALID_MFA_CODE", "The authenticator code is invalid");
    }
    const recoveryCodes = generateRecoveryCodes(MFA_RECOVERY_CODE_COUNT);
    const now = new Date();
    await tx.user.update({
      where: { id: actor.userId },
      data: {
        mfaEnabled: true,
        mfaSecret: account.mfaPendingSecret,
        mfaPendingSecret: null,
        mfaPendingExpiresAt: null,
        mfaEnabledAt: now,
        mfaLastUsedStep: verified.step,
        mfaBackupCodes: JSON.stringify(recoveryCodes.map(hashRecoveryCode)),
        failedLoginAttempts: 0,
        lockedUntil: null,
      },
    });
    await this.audit.record(tx, {
      tenantId: actor.tenantId,
      action: "auth.mfa_enabled",
      entityType: "User",
      entityId: actor.userId,
      actorUserId: actor.userId,
      actorMembershipId: actor.membershipId,
      after: { recoveryCodesIssued: recoveryCodes.length },
    });
    return { enabled: true, recoveryCodes };
  }

  async verifySecondFactor(
    tx: Prisma.TransactionClient,
    account: User,
    code: string,
  ): Promise<MfaVerificationResult> {
    if (!account.mfaEnabled || !account.mfaSecret) {
      throw badRequest("MFA_NOT_ENABLED", "Two-factor authentication is not enabled");
    }
    const secret = this.decryptSecret(account.mfaSecret);
    if (!secret) throw badRequest("MFA_NOT_CONFIGURED", "Two-factor authentication is not configured correctly");
    const verified = verifyTotp(secret, code, {
      stepSeconds: MFA_TOTP_STEP_SECONDS,
      digits: MFA_TOTP_DIGITS,
      window: MFA_TOTP_WINDOW,
    });
    if (verified.valid && verified.step !== undefined) {
      if (account.mfaLastUsedStep !== null && verified.step <= account.mfaLastUsedStep) {
        throw badRequest("MFA_CODE_REUSED", "This authenticator code has already been used");
      }
      await tx.user.update({
        where: { id: account.id },
        data: { mfaLastUsedStep: verified.step },
      });
      return { method: "totp" };
    }
    if (normalizeRecoveryCode(code).length >= 8) {
      const hashes = parseRecoveryCodeHashes(account.mfaBackupCodes);
      const hash = hashRecoveryCode(code);
      const index = hashes.indexOf(hash);
      if (index >= 0) {
        hashes.splice(index, 1);
        await tx.user.update({
          where: { id: account.id },
          data: { mfaBackupCodes: hashes.length > 0 ? JSON.stringify(hashes) : null },
        });
        return { method: "recovery_code" };
      }
    }
    throw badRequest("INVALID_MFA_CODE", "The authenticator code is invalid");
  }

  async disable(user: AuthUser, input: MfaDisableDto): Promise<{ disabled: true }> {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const account = await this.accountFor(tx, user.userId);
      if (!account.mfaEnabled) throw badRequest("MFA_NOT_ENABLED", "Two-factor authentication is not enabled");
      const settings = await tx.tenantSettings.findUnique({ where: { tenantId: user.tenantId } });
      const features = (settings?.features ?? {}) as Record<string, unknown>;
      if (features.requireMfa === true) {
        throw conflict("MFA_REQUIRED_BY_TENANT", "Two-factor authentication is required by your workspace");
      }
      const valid = await this.crypto.verifyPassword(account.passwordHash, input.password);
      if (!valid) throw badRequest("INVALID_PASSWORD", "Current password is incorrect");
      const verification = await this.verifySecondFactor(tx, account, input.code);
      await tx.user.update({
        where: { id: user.userId },
        data: {
          mfaEnabled: false,
          mfaSecret: null,
          mfaPendingSecret: null,
          mfaPendingExpiresAt: null,
          mfaBackupCodes: null,
          mfaLastUsedStep: null,
          mfaEnabledAt: null,
        },
      });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "auth.mfa_disabled",
        entityType: "User",
        entityId: user.userId,
        actorUserId: user.userId,
        actorMembershipId: user.membershipId,
        metadata: { method: verification.method },
      });
      return { disabled: true };
    });
  }

  async regenerateRecoveryCodes(
    user: AuthUser,
    input: MfaRegenerateRecoveryCodesDto,
  ): Promise<{ recoveryCodes: string[] }> {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const account = await this.accountFor(tx, user.userId);
      if (!account.mfaEnabled) throw badRequest("MFA_NOT_ENABLED", "Two-factor authentication is not enabled");
      const valid = await this.crypto.verifyPassword(account.passwordHash, input.password);
      if (!valid) throw badRequest("INVALID_PASSWORD", "Current password is incorrect");
      const verification = await this.verifySecondFactor(tx, account, input.code);
      const recoveryCodes = generateRecoveryCodes(MFA_RECOVERY_CODE_COUNT);
      await tx.user.update({
        where: { id: user.userId },
        data: { mfaBackupCodes: JSON.stringify(recoveryCodes.map(hashRecoveryCode)) },
      });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "auth.mfa_recovery_codes_regenerated",
        entityType: "User",
        entityId: user.userId,
        actorUserId: user.userId,
        actorMembershipId: user.membershipId,
        metadata: { method: verification.method, recoveryCodesIssued: recoveryCodes.length },
      });
      return { recoveryCodes };
    });
  }
}
