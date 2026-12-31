import {
  base32Decode,
  base32Encode,
  buildOtpAuthUrl,
  currentTotpStep,
  generateBase32Secret,
  hotp,
  totpCode,
  verifyTotp,
} from "./totp";

const RFC_SECRET_ASCII = Buffer.from("12345678901234567890", "ascii");
const RFC_SECRET_BASE32 = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";

describe("TOTP helpers", () => {
  it("matches RFC 4648 base32 vectors and round-trips random secrets", () => {
    expect(base32Encode(RFC_SECRET_ASCII)).toBe(RFC_SECRET_BASE32);
    expect(base32Decode(RFC_SECRET_BASE32).toString("ascii")).toBe("12345678901234567890");
    const secret = generateBase32Secret();
    expect(secret).toMatch(/^[A-Z2-7]+$/);
    expect(base32Decode(secret)).toHaveLength(20);
    expect(() => base32Decode("not-base32!")).toThrow("Invalid base32 secret");
  });

  it("matches RFC 4226 HOTP test vectors", () => {
    expect(hotp(RFC_SECRET_ASCII, 0)).toBe("755224");
    expect(hotp(RFC_SECRET_ASCII, 1)).toBe("287082");
    expect(hotp(RFC_SECRET_ASCII, 2)).toBe("359152");
  });

  it("matches RFC 6238 TOTP vectors at 30-second steps", () => {
    expect(totpCode(RFC_SECRET_BASE32, 59_000)).toBe("287082");
    expect(totpCode(RFC_SECRET_BASE32, 1_111_111_109_000)).toBe("081804");
    expect(totpCode(RFC_SECRET_BASE32, 1_234_567_890_000)).toBe("005924");
  });

  it("accepts the current step and adjacent windows while rejecting stale or malformed codes", () => {
    const now = 1_700_000_000_000;
    const stepSeconds = 30;
    const currentStep = currentTotpStep(now, stepSeconds);
    const secret = generateBase32Secret();
    const previous = hotp(base32Decode(secret), currentStep - 1);
    const next = hotp(base32Decode(secret), currentStep + 1);
    const current = hotp(base32Decode(secret), currentStep);

    expect(verifyTotp(secret, current, { timeMs: now })).toEqual({ valid: true, step: currentStep });
    expect(verifyTotp(secret, previous, { timeMs: now })).toEqual({ valid: true, step: currentStep - 1 });
    expect(verifyTotp(secret, next, { timeMs: now })).toEqual({ valid: true, step: currentStep + 1 });
    expect(verifyTotp(secret, "12345", { timeMs: now })).toEqual({ valid: false });
    expect(verifyTotp(secret, "abcdef", { timeMs: now })).toEqual({ valid: false });
    expect(verifyTotp(secret, previous, { timeMs: now, window: 0 })).toEqual({ valid: false });
    expect(verifyTotp("INVALID!", current, { timeMs: now })).toEqual({ valid: false });
  });

  it("builds an authenticator enrollment URL with encoded labels", () => {
    const url = buildOtpAuthUrl("JBSWY3DPEHPK3PXP", "owner@example.com", "HRMS");
    expect(url).toContain("otpauth://totp/HRMS:owner%40example.com?");
    expect(url).toContain("secret=JBSWY3DPEHPK3PXP");
    expect(url).toContain("issuer=HRMS");
    expect(url).toContain("period=30");
    expect(url).toContain("digits=6");
  });
});
