import { randomInt } from "node:crypto";
import { sha256Hex } from "../../common/utils";

const RECOVERY_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function normalizeRecoveryCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function generateRecoveryCodes(count = 8, length = 8): string[] {
  const codes: string[] = [];
  for (let index = 0; index < count; index += 1) {
    let raw = "";
    for (let position = 0; position < length; position += 1) {
      raw += RECOVERY_CODE_ALPHABET[randomInt(RECOVERY_CODE_ALPHABET.length)];
    }
    codes.push(`${raw.slice(0, 4)}-${raw.slice(4)}`);
  }
  return codes;
}

export function hashRecoveryCode(code: string): string {
  return sha256Hex(normalizeRecoveryCode(code));
}

export function parseRecoveryCodeHashes(payload: string | null): string[] {
  if (!payload) return [];
  try {
    const parsed: unknown = JSON.parse(payload);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((entry): entry is string => typeof entry === "string");
  } catch {
    return [];
  }
}

export function remainingRecoveryCodes(payload: string | null): number {
  return parseRecoveryCodeHashes(payload).length;
}
