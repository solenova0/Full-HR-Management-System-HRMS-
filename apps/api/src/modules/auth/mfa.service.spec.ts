import { HttpException } from "@nestjs/common";
import { MfaService } from "./mfa.service";
import { hashRecoveryCode } from "./recovery-codes";
import { currentTotpStep, totpCode } from "./totp";

const userId = "11111111-1111-4111-8111-111111111111";
const tenantId = "22222222-2222-4222-8222-222222222222";
const membershipId = "33333333-3333-4333-8333-333333333333";
const email = "owner@example.com";
const user = {
  userId,
  tenantId,
  membershipId,
  sessionId: "44444444-4444-4444-8444-444444444444",
  email,
  firstName: "Alex",
  lastName: "Diaz",
  roles: [],
  permissions: [],
  dataScope: "SELF" as const,
  employeeId: null,
};

function makeAccount(overrides: Record<string, unknown> = {}) {
  return {
    id: userId,
    email,
    passwordHash: "hash",
    firstName: "Alex",
    lastName: "Diaz",
    status: "ACTIVE",
    emailVerifiedAt: new Date("2026-01-01T00:00:00.000Z"),
    failedLoginAttempts: 0,
    lockedUntil: null as Date | null,
    mfaEnabled: false,
    mfaSecret: null as string | null,
    mfaPendingSecret: null as string | null,
    mfaPendingExpiresAt: null as Date | null,
    mfaBackupCodes: null as string | null,
    mfaLastUsedStep: null as number | null,
    mfaEnabledAt: null as Date | null,
    ...overrides,
  };
}

function makeHarness(options: { account?: ReturnType<typeof makeAccount> } = {}) {
  const account = options.account ?? makeAccount();
  const tx = {
    user: {
      findUnique: jest.fn().mockResolvedValue(account),
      update: jest.fn().mockResolvedValue(account),
    },
    tenantSettings: { findUnique: jest.fn().mockResolvedValue({ features: {} }) },
  };
  const tenantPrisma = {
    run: jest.fn((_tenantId: string, callback: (client: typeof tx) => unknown) => callback(tx)),
  };
  const crypto = {
    encrypt: jest.fn((value: string) => `enc:${value}`),
    decrypt: jest.fn((value: string) => value.replace(/^enc:/, "")),
    verifyPassword: jest.fn().mockResolvedValue(true),
  };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const config = {
    get: jest.fn((key: string) => (key === "MFA_ISSUER" ? "HRMS" : undefined)),
  };
  const service = new MfaService(
    tenantPrisma as never,
    crypto as never,
    audit as never,
    config as never,
  );
  return { service, tx, tenantPrisma, crypto, audit };
}

async function expectHttpError(promise: Promise<unknown>, status: number, code: string): Promise<void> {
  try {
    await promise;
    throw new Error("Expected HTTP error");
  } catch (error) {
    expect(error).toBeInstanceOf(HttpException);
    expect((error as HttpException).getStatus()).toBe(status);
    expect((error as HttpException).getResponse()).toMatchObject({ code });
  }
}

describe("MfaService", () => {
  it("returns current enrollment and recovery-code status", async () => {
    const { service } = makeHarness({
      account: makeAccount({
        mfaEnabled: true,
        mfaEnabledAt: new Date("2026-12-01T00:00:00.000Z"),
        mfaBackupCodes: JSON.stringify([hashRecoveryCode("AAAA-BBBB")]),
      }),
    });
    const status = await service.status(user);
    expect(status).toMatchObject({ enabled: true, pending: false, recoveryCodesRemaining: 1 });
  });

  it("starts enrollment with an encrypted pending secret and otpauth URL", async () => {
    const { service, tx, audit } = makeHarness();
    const result = await service.enroll(user);
    expect(result.secret).toMatch(/^[A-Z2-7]+$/);
    expect(result.issuer).toBe("HRMS");
    expect(result.otpauthUrl).toContain(`secret=${result.secret}`);
    expect(result.otpauthUrl).toContain("issuer=HRMS");
    expect(result.expiresAt.getTime()).toBeGreaterThan(Date.now());
    expect(tx.user.update).toHaveBeenCalledWith({
      where: { id: userId },
      data: {
        mfaPendingSecret: `enc:${result.secret}`,
        mfaPendingExpiresAt: result.expiresAt,
      },
    });
    expect(audit.record).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ action: "auth.mfa_enrollment_started", entityId: userId }),
    );
  });

  it("rejects enrollment when MFA is already enabled", async () => {
    const { service } = makeHarness({ account: makeAccount({ mfaEnabled: true }) });
    await expectHttpError(service.enroll(user), 409, "MFA_ALREADY_ENABLED");
  });

  it("confirms enrollment with a valid code and returns one-time recovery codes", async () => {
    const secret = "JBSWY3DPEHPK3PXP";
    const { service, tx, audit } = makeHarness({
      account: makeAccount({
        mfaPendingSecret: `enc:${secret}`,
        mfaPendingExpiresAt: new Date(Date.now() + 60_000),
      }),
    });
    const result = await service.confirm(user, { code: totpCode(secret) });
    expect(result.enabled).toBe(true);
    expect(result.recoveryCodes).toHaveLength(8);
    for (const code of result.recoveryCodes) expect(code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    const update = tx.user.update.mock.calls[0]?.[0];
    expect(update.data).toMatchObject({
      mfaEnabled: true,
      mfaSecret: `enc:${secret}`,
      mfaPendingSecret: null,
      mfaPendingExpiresAt: null,
      failedLoginAttempts: 0,
      lockedUntil: null,
    });
    const hashes = JSON.parse(update.data.mfaBackupCodes) as string[];
    expect(hashes).toHaveLength(8);
    expect(audit.record).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ action: "auth.mfa_enabled", entityId: userId }),
    );
  });

  it("rejects expired enrollment and invalid confirmation codes", async () => {
    const secret = "JBSWY3DPEHPK3PXP";
    const expired = makeHarness({
      account: makeAccount({
        mfaPendingSecret: `enc:${secret}`,
        mfaPendingExpiresAt: new Date(Date.now() - 60_000),
      }),
    });
    await expectHttpError(expired.service.confirm(user, { code: "123456" }), 400, "MFA_ENROLLMENT_EXPIRED");

    const invalid = makeHarness({
      account: makeAccount({
        mfaPendingSecret: `enc:${secret}`,
        mfaPendingExpiresAt: new Date(Date.now() + 60_000),
      }),
    });
    await expectHttpError(invalid.service.confirm(user, { code: "000000" }), 400, "INVALID_MFA_CODE");
  });

  it("blocks reused TOTP steps", async () => {
    const secret = "JBSWY3DPEHPK3PXP";
    const { service } = makeHarness({
      account: makeAccount({
        mfaEnabled: true,
        mfaSecret: `enc:${secret}`,
        mfaLastUsedStep: currentTotpStep(),
      }),
    });
    await expectHttpError(service.disable(user, { password: "Password123!", code: totpCode(secret) }), 400, "MFA_CODE_REUSED");
  });

  it("disables MFA after password and TOTP verification", async () => {
    const secret = "JBSWY3DPEHPK3PXP";
    const { service, tx, audit } = makeHarness({
      account: makeAccount({
        mfaEnabled: true,
        mfaSecret: `enc:${secret}`,
        mfaLastUsedStep: currentTotpStep() - 5,
      }),
    });
    const result = await service.disable(user, { password: "Password123!", code: totpCode(secret) });
    expect(result).toEqual({ disabled: true });
    expect(tx.user.update).toHaveBeenCalledWith({
      where: { id: userId },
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
    expect(audit.record).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ action: "auth.mfa_disabled", entityId: userId }),
    );
  });

  it("accepts and consumes a recovery code for MFA disable", async () => {
    const { service, tx, audit } = makeHarness({
      account: makeAccount({
        mfaEnabled: true,
        mfaSecret: "enc:JBSWY3DPEHPK3PXP",
        mfaBackupCodes: JSON.stringify([hashRecoveryCode("AAAA-BBBB"), hashRecoveryCode("CCCC-DDDD")]),
      }),
    });
    await expect(service.disable(user, { password: "Password123!", code: "aaaa-bbbb" })).resolves.toEqual({
      disabled: true,
    });
    const firstUpdate = tx.user.update.mock.calls[0]?.[0];
    expect(JSON.parse(firstUpdate.data.mfaBackupCodes)).toEqual([hashRecoveryCode("CCCC-DDDD")]);
    expect(audit.record).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ action: "auth.mfa_disabled", metadata: { method: "recovery_code" } }),
    );
  });

  it("rejects a wrong password before verifying the MFA code", async () => {
    const { service, crypto, tx } = makeHarness({
      account: makeAccount({ mfaEnabled: true, mfaSecret: "enc:JBSWY3DPEHPK3PXP" }),
    });
    crypto.verifyPassword.mockResolvedValue(false);
    await expectHttpError(service.disable(user, { password: "wrong", code: "123456" }), 400, "INVALID_PASSWORD");
    expect(tx.user.update).not.toHaveBeenCalled();
  });

  it("regenerates recovery codes after re-authentication", async () => {
    const secret = "JBSWY3DPEHPK3PXP";
    const { service, tx, audit } = makeHarness({
      account: makeAccount({
        mfaEnabled: true,
        mfaSecret: `enc:${secret}`,
        mfaLastUsedStep: currentTotpStep() - 5,
        mfaBackupCodes: JSON.stringify([hashRecoveryCode("AAAA-BBBB")]),
      }),
    });
    const result = await service.regenerateRecoveryCodes(user, {
      password: "Password123!",
      code: totpCode(secret),
    });
    expect(result.recoveryCodes).toHaveLength(8);
    expect(tx.user.update).toHaveBeenLastCalledWith({
      where: { id: userId },
      data: { mfaBackupCodes: expect.any(String) },
    });
    expect(audit.record).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ action: "auth.mfa_recovery_codes_regenerated", entityId: userId }),
    );
  });
});

describe("MfaService tenant policy status", () => {
  it("reports whether the workspace requires MFA", async () => {
    const { service, tx } = makeHarness();
    tx.tenantSettings.findUnique.mockResolvedValue({ features: { requireMfa: true } });
    const status = await service.status(user);
    expect(status.tenantRequired).toBe(true);
  });

  it("blocks disabling MFA while the workspace requires it", async () => {
    const secret = "JBSWY3DPEHPK3PXP";
    const { service, tx } = makeHarness({
      account: makeAccount({
        mfaEnabled: true,
        mfaSecret: `enc:${secret}`,
        mfaLastUsedStep: currentTotpStep() - 5,
      }),
    });
    tx.tenantSettings.findUnique.mockResolvedValue({ features: { requireMfa: true } });
    await expectHttpError(
      service.disable(user, { password: "Password123!", code: totpCode(secret) }),
      409,
      "MFA_REQUIRED_BY_TENANT",
    );
    expect(tx.user.update).not.toHaveBeenCalled();
  });
});
