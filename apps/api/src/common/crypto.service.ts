import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import * as argon2 from "argon2";
import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from "node:crypto";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

@Injectable()
export class CryptoService {
  constructor(private readonly config: ConfigService) {}

  generateOpaqueToken(tenantId?: string): string {
    const secret = randomBytes(32).toString("base64url");
    return tenantId ? `${tenantId}.${secret}` : secret;
  }

  tenantIdFromToken(token: string): string | null {
    const dot = token.indexOf(".");
    if (dot <= 0) return null;
    const candidate = token.slice(0, dot);
    return UUID_RE.test(candidate) ? candidate : null;
  }

  newId(): string {
    return randomUUID();
  }

  async hashPassword(password: string): Promise<string> {
    return argon2.hash(password, { type: argon2.argon2id, memoryCost: 19_456, timeCost: 2, parallelism: 1 });
  }

  async verifyPassword(hash: string, password: string): Promise<boolean> {
    try {
      return await argon2.verify(hash, password);
    } catch {
      return false;
    }
  }

  private key(): Buffer {
    const secret = this.config.get<string>("ENCRYPTION_KEY") ?? this.config.get<string>("JWT_ACCESS_SECRET") ?? "dev-only-key";
    return createHash("sha256").update(secret, "utf8").digest();
  }

  encrypt(plaintext: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", this.key(), iv);
    const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `v1.${iv.toString("base64url")}.${tag.toString("base64url")}.${encrypted.toString("base64url")}`;
  }

  decrypt(payload: string): string {
    const [version, ivRaw, tagRaw, dataRaw] = payload.split(".");
    if (version !== "v1" || !ivRaw || !tagRaw || !dataRaw) throw new Error("Invalid encrypted payload");
    const decipher = createDecipheriv("aes-256-gcm", this.key(), Buffer.from(ivRaw, "base64url"));
    decipher.setAuthTag(Buffer.from(tagRaw, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(dataRaw, "base64url")), decipher.final()]).toString("utf8");
  }

  last4(value: string): string {
    const normalized = value.replace(/\s+/g, "");
    return normalized.slice(-4);
  }
}
