import { HttpException } from "@nestjs/common";
import { sha256Hex } from "../../common/utils";
import { AuthService } from "./auth.service";
import { hashRecoveryCode } from "./recovery-codes";
import { currentTotpStep, totpCode } from "./totp";

const userId = "11111111-1111-4111-8111-111111111111";
const tenantId = "22222222-2222-4222-8222-222222222222";
const membershipId = "33333333-3333-4333-8333-333333333333";
const email = "owner@example.com";

const membershipRow = {
  user_id: userId,
  tenant_id: tenantId,
  tenant_slug: "acme",
  membership_id: membershipId,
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

function makeHarness(options: { account?: ReturnType<typeof makeAccount> | null; passwordValid?: boolean } = {}) {
  const account = options.account === undefined ? makeAccount() : options.account;
  const tx = {
    membership: {
      findUnique: jest.fn().mockResolvedValue({ id: membershipId, userId, status: "ACTIVE", employeeId: null }),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    user: {
      findUnique: jest.fn().mockResolvedValue(account),
      update: jest.fn().mockResolvedValue(account),
    },
    employee: { findUnique: jest.fn().mockResolvedValue(null) },
    verificationToken: {
      findUnique: jest.fn().mockResolvedValue(null),
      update: jest.fn().mockResolvedValue(undefined),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      create: jest.fn().mockResolvedValue(undefined),
    },
    session: {
      findMany: jest.fn().mockResolvedValue([]),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    refreshToken: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
  };
  const prisma = {
    user: {
      findUnique: jest.fn().mockResolvedValue(account),
      update: jest.fn().mockResolvedValue(account),
    },
    tenant: { findMany: jest.fn().mockResolvedValue([]) },
    $queryRaw: jest.fn().mockResolvedValue([membershipRow]),
  };
  const tenantPrisma = {
    run: jest.fn((_tenantId: string, callback: (client: typeof tx) => unknown) => callback(tx)),
  };
  const session = {
    issueSession: jest.fn().mockResolvedValue({
      accessToken: "access",
      refreshToken: "refresh",
      csrfToken: "csrf",
      expiresIn: 900,
      sessionExpiresAt: new Date("2026-12-31T00:00:00.000Z"),
    }),
    buildAuthContext: jest.fn().mockResolvedValue({ user: { id: userId }, tenant: { id: tenantId } }),
    verifyTenantSelectionToken: jest.fn(),
    signTenantSelectionToken: jest.fn(),
    signMfaChallengeToken: jest.fn().mockResolvedValue("mfa-challenge-token"),
    verifyMfaChallengeToken: jest.fn(),
    accessTtlSeconds: 900,
    mfaTtlSeconds: 300,
  };
  const crypto = {
    verifyPassword: jest.fn().mockResolvedValue(options.passwordValid ?? true),
    hashPassword: jest.fn().mockResolvedValue("new-hash"),
    generateOpaqueToken: jest.fn().mockReturnValue("resend-token-value"),
    tenantIdFromToken: jest.fn().mockReturnValue(tenantId),
    encrypt: jest.fn((value: string) => `enc:${value}`),
    decrypt: jest.fn((value: string) => value.replace(/^enc:/, "")),
    newId: jest.fn(),
  };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const outbox = { emit: jest.fn().mockResolvedValue(undefined) };
  const config = {
    get: jest.fn((key: string) => {
      if (key === "NODE_ENV") return "test";
      if (key === "APP_URL") return "http://localhost:3000";
      return undefined;
    }),
  };
  const service = new AuthService(
    prisma as never,
    tenantPrisma as never,
    session as never,
    crypto as never,
    audit as never,
    outbox as never,
    {} as never,
    {} as never,
    config as never,
    {} as never,
  );
  return { service, prisma, tenantPrisma, tx, session, crypto, audit, outbox };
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

describe("AuthService login security", () => {
  it("blocks unverified accounts before issuing a session", async () => {
    const { service, tenantPrisma, session } = makeHarness({
      account: makeAccount({ emailVerifiedAt: null }),
    });
    await expectHttpError(service.login({ email, password: "Password123!" }), 403, "EMAIL_NOT_VERIFIED");
    expect(tenantPrisma.run).not.toHaveBeenCalled();
    expect(session.issueSession).not.toHaveBeenCalled();
  });

  it("locks the account after the configured failed-attempt threshold", async () => {
    const { service, prisma, session } = makeHarness({
      account: makeAccount({ failedLoginAttempts: 4 }),
      passwordValid: false,
    });
    await expectHttpError(service.login({ email, password: "wrong" }), 429, "ACCOUNT_LOCKED");
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: userId },
      data: { failedLoginAttempts: 5, lockedUntil: expect.any(Date) },
    });
    expect(session.issueSession).not.toHaveBeenCalled();
  });

  it("rejects an active lock without verifying the password or extending it", async () => {
    const lockedUntil = new Date(Date.now() + 10 * 60_000);
    const { service, prisma, crypto } = makeHarness({
      account: makeAccount({ failedLoginAttempts: 5, lockedUntil }),
    });
    await expectHttpError(service.login({ email, password: "Password123!" }), 429, "ACCOUNT_LOCKED");
    expect(crypto.verifyPassword).not.toHaveBeenCalled();
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it("starts a fresh attempt window after the lock expires", async () => {
    const { service, prisma } = makeHarness({
      account: makeAccount({ failedLoginAttempts: 5, lockedUntil: new Date(Date.now() - 60_000) }),
      passwordValid: false,
    });
    await expectHttpError(service.login({ email, password: "wrong" }), 401, "INVALID_CREDENTIALS");
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: userId },
      data: { failedLoginAttempts: 1, lockedUntil: null },
    });
  });

  it("clears previous failed attempts after a valid password", async () => {
    const { service, prisma, session } = makeHarness({
      account: makeAccount({ failedLoginAttempts: 3 }),
    });
    const result = await service.login({ email, password: "Password123!" });
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: userId },
      data: { failedLoginAttempts: 0, lockedUntil: null },
    });
    expect(result).toMatchObject({ accessToken: "access" });
    expect(session.issueSession).toHaveBeenCalled();
  });
});

describe("AuthService verification and password reset", () => {
  it("resends verification with a fresh token and emails a new link", async () => {
    const { service, tx, outbox, audit } = makeHarness({
      account: makeAccount({ emailVerifiedAt: null }),
    });
    const result = await service.resendVerification({ email });
    expect(result).toEqual({ sent: true, verificationToken: "resend-token-value" });
    expect(tx.verificationToken.updateMany).toHaveBeenCalledWith({
      where: { userId, type: "EMAIL_VERIFICATION", usedAt: null },
      data: { usedAt: expect.any(Date) },
    });
    expect(tx.verificationToken.create).toHaveBeenCalledWith({
      data: {
        tenantId,
        userId,
        type: "EMAIL_VERIFICATION",
        tokenHash: sha256Hex("resend-token-value"),
        expiresAt: expect.any(Date),
      },
    });
    expect(outbox.emit).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        eventType: "EMAIL_SEND",
        payload: expect.objectContaining({ to: email, text: expect.stringContaining("resend-token-value") }),
      }),
    );
    expect(audit.record).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ action: "auth.verification_requested", entityId: userId }),
    );
  });

  it("returns a generic response for verified or unknown accounts", async () => {
    const { service, tenantPrisma, outbox } = makeHarness();
    await expect(service.resendVerification({ email })).resolves.toEqual({ sent: true });
    expect(tenantPrisma.run).not.toHaveBeenCalled();
    expect(outbox.emit).not.toHaveBeenCalled();

    const unknownHarness = makeHarness({ account: null });
    await expect(unknownHarness.service.resendVerification({ email: "missing@example.com" })).resolves.toEqual({ sent: true });
    expect(unknownHarness.outbox.emit).not.toHaveBeenCalled();
  });

  it("clears lockout state when verifying an email", async () => {
    const { service, tx, crypto } = makeHarness();
    tx.verificationToken.findUnique.mockResolvedValue({
      id: "44444444-4444-4444-8444-444444444444",
      userId,
      type: "EMAIL_VERIFICATION",
      usedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
    });
    const result = await service.verifyEmail({ token: "verification-token-value" });
    expect(result).toEqual({ verified: true });
    expect(crypto.tenantIdFromToken).toHaveBeenCalledWith("verification-token-value");
    expect(tx.user.update).toHaveBeenCalledWith({
      where: { id: userId },
      data: { emailVerifiedAt: expect.any(Date), failedLoginAttempts: 0, lockedUntil: null },
    });
  });

  it("clears lockout state when resetting a password", async () => {
    const { service, tx } = makeHarness();
    tx.verificationToken.findUnique.mockResolvedValue({
      id: "55555555-5555-4555-8555-555555555555",
      userId,
      type: "PASSWORD_RESET",
      usedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
    });
    const result = await service.resetPassword({ token: "reset-token-value", password: "Password123!" });
    expect(result).toEqual({ reset: true });
    expect(tx.user.update).toHaveBeenCalledWith({
      where: { id: userId },
      data: { passwordHash: "new-hash", failedLoginAttempts: 0, lockedUntil: null },
    });
  });
});

describe("AuthService MFA challenges", () => {
  it("returns an MFA challenge instead of a session when MFA is enabled", async () => {
    const { service, session, tenantPrisma } = makeHarness({
      account: makeAccount({ mfaEnabled: true, mfaSecret: "enc:SECRET" }),
    });
    const result = await service.login({ email, password: "Password123!" });
    expect(result).toEqual({ requiresMfa: true, mfaToken: "mfa-challenge-token", expiresIn: 300 });
    expect(session.signMfaChallengeToken).toHaveBeenCalledWith(userId, email, undefined);
    expect(tenantPrisma.run).not.toHaveBeenCalled();
  });

  it("completes sign-in with a valid TOTP code and records the consumed step", async () => {
    const secret = "JBSWY3DPEHPK3PXP";
    const { service, prisma, session } = makeHarness({
      account: makeAccount({
        mfaEnabled: true,
        mfaSecret: `enc:${secret}`,
        mfaLastUsedStep: currentTotpStep() - 5,
        failedLoginAttempts: 1,
      }),
    });
    session.verifyMfaChallengeToken.mockResolvedValue({
      sub: userId,
      email,
      type: "mfa_challenge",
    });
    const result = await service.verifyMfa({ mfaToken: "mfa-token-value", code: totpCode(secret) });
    expect(result).toMatchObject({ accessToken: "access" });
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: userId },
      data: { mfaLastUsedStep: currentTotpStep() },
    });
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: userId },
      data: { failedLoginAttempts: 0, lockedUntil: null },
    });
  });

  it("rejects a replayed TOTP code and counts a failed MFA attempt", async () => {
    const secret = "JBSWY3DPEHPK3PXP";
    const { service, prisma, session } = makeHarness({
      account: makeAccount({
        mfaEnabled: true,
        mfaSecret: `enc:${secret}`,
        mfaLastUsedStep: currentTotpStep(),
        failedLoginAttempts: 1,
      }),
    });
    session.verifyMfaChallengeToken.mockResolvedValue({
      sub: userId,
      email,
      type: "mfa_challenge",
    });
    await expectHttpError(
      service.verifyMfa({ mfaToken: "mfa-token-value", code: totpCode(secret) }),
      401,
      "INVALID_MFA_CODE",
    );
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: userId },
      data: { failedLoginAttempts: 2, lockedUntil: null },
    });
  });

  it("consumes a recovery code and removes it from stored hashes", async () => {
    const secret = "JBSWY3DPEHPK3PXP";
    const hashes = [hashRecoveryCode("AAAA-BBBB"), hashRecoveryCode("CCCC-DDDD")];
    const { service, prisma, session } = makeHarness({
      account: makeAccount({
        mfaEnabled: true,
        mfaSecret: `enc:${secret}`,
        mfaBackupCodes: JSON.stringify(hashes),
      }),
    });
    session.verifyMfaChallengeToken.mockResolvedValue({
      sub: userId,
      email,
      type: "mfa_challenge",
    });
    const result = await service.verifyMfa({ mfaToken: "mfa-token-value", code: "aaaa-bbbb" });
    expect(result).toMatchObject({ accessToken: "access" });
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: userId },
      data: { mfaBackupCodes: JSON.stringify([hashes[1]]) },
    });
  });

  it("locks the account after the configured failed MFA attempt threshold", async () => {
    const secret = "JBSWY3DPEHPK3PXP";
    const { service, prisma, session } = makeHarness({
      account: makeAccount({
        mfaEnabled: true,
        mfaSecret: `enc:${secret}`,
        failedLoginAttempts: 4,
      }),
    });
    session.verifyMfaChallengeToken.mockResolvedValue({
      sub: userId,
      email,
      type: "mfa_challenge",
    });
    await expectHttpError(
      service.verifyMfa({ mfaToken: "mfa-token-value", code: "000000" }),
      429,
      "ACCOUNT_LOCKED",
    );
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: userId },
      data: { failedLoginAttempts: 5, lockedUntil: expect.any(Date) },
    });
  });

  it("rejects expired or invalid MFA challenge tokens", async () => {
    const { service, session } = makeHarness();
    session.verifyMfaChallengeToken.mockResolvedValue(null);
    await expectHttpError(
      service.verifyMfa({ mfaToken: "expired-mfa-token", code: "123456" }),
      401,
      "INVALID_MFA_TOKEN",
    );
  });
});
