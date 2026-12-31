import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32Encode(buffer: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = "";
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  return output;
}

export function base32Decode(input: string): Buffer {
  const normalized = input.toUpperCase().replace(/\s+/g, "").replace(/=+$/, "");
  if (!normalized) throw new Error("Invalid base32 secret");
  let bits = 0;
  let value = 0;
  const output: number[] = [];
  for (const char of normalized) {
    const index = BASE32_ALPHABET.indexOf(char);
    if (index === -1) throw new Error("Invalid base32 secret");
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      output.push((value >>> bits) & 0xff);
    }
  }
  return Buffer.from(output);
}

export function generateBase32Secret(bytes = 20): string {
  return base32Encode(randomBytes(bytes));
}

export function hotp(secret: Buffer, counter: number, digits = 6): string {
  const counterBuffer = Buffer.alloc(8);
  counterBuffer.writeBigUInt64BE(BigInt(counter));
  const digest = createHmac("sha1", secret).update(counterBuffer).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary =
    ((digest[offset] & 0x7f) << 24) |
    ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) |
    (digest[offset + 3] & 0xff);
  return String(binary % 10 ** digits).padStart(digits, "0");
}

export function currentTotpStep(timeMs = Date.now(), stepSeconds = 30): number {
  return Math.floor(timeMs / 1000 / stepSeconds);
}

export function totpCode(
  secretBase32: string,
  timeMs = Date.now(),
  stepSeconds = 30,
  digits = 6,
): string {
  return hotp(base32Decode(secretBase32), currentTotpStep(timeMs, stepSeconds), digits);
}

export interface VerifyTotpOptions {
  timeMs?: number;
  stepSeconds?: number;
  digits?: number;
  window?: number;
}

export function verifyTotp(
  secretBase32: string,
  token: string,
  options: VerifyTotpOptions = {},
): { valid: boolean; step?: number } {
  const stepSeconds = options.stepSeconds ?? 30;
  const digits = options.digits ?? 6;
  const window = options.window ?? 1;
  const normalized = token.replace(/\s+/g, "");
  if (!new RegExp(`^\\d{${digits}}$`).test(normalized)) return { valid: false };
  let secret: Buffer;
  try {
    secret = base32Decode(secretBase32);
  } catch {
    return { valid: false };
  }
  const currentStep = currentTotpStep(options.timeMs ?? Date.now(), stepSeconds);
  const provided = Buffer.from(normalized, "utf8");
  for (let offset = -window; offset <= window; offset += 1) {
    const candidateStep = currentStep + offset;
    if (candidateStep < 0) continue;
    const expected = Buffer.from(hotp(secret, candidateStep, digits), "utf8");
    if (expected.length === provided.length && timingSafeEqual(expected, provided)) {
      return { valid: true, step: candidateStep };
    }
  }
  return { valid: false };
}

export function buildOtpAuthUrl(
  secretBase32: string,
  accountName: string,
  issuer = "HRMS",
  stepSeconds = 30,
  digits = 6,
): string {
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(accountName)}`;
  const params = new URLSearchParams({
    secret: secretBase32,
    issuer,
    algorithm: "SHA1",
    digits: String(digits),
    period: String(stepSeconds),
  });
  return `otpauth://totp/${label}?${params.toString()}`;
}
