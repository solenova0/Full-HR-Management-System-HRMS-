import { Global, Injectable, Module, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import Redis from "ioredis";

@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private client: Redis | null = null;
  private readonly memory = new Map<string, { value: string; expiresAt: number }>();

  constructor(private readonly config: ConfigService) {}

  async onModuleInit(): Promise<void> {
    const url = this.config.get<string>("REDIS_URL");
    if (!url) return;
    this.client = new Redis(url, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      connectTimeout: 2_000,
    });
    this.client.on("error", () => undefined);
    try {
      await this.client.connect();
    } catch {
      this.client = null;
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.client) {
      try {
        await this.client.quit();
      } catch {
        this.client.disconnect();
      }
    }
  }

  async ping(): Promise<boolean> {
    if (!this.client) return false;
    try {
      return (await this.client.ping()) === "PONG";
    } catch {
      return false;
    }
  }

  async incrementWithTtl(key: string, ttlSeconds: number): Promise<{ count: number; ttl: number }> {
    if (this.client) {
      try {
        const count = await this.client.incr(key);
        if (count === 1) await this.client.expire(key, ttlSeconds);
        const ttl = await this.client.ttl(key);
        return { count, ttl: ttl > 0 ? ttl : ttlSeconds };
      } catch {
        // fall through to memory fallback
      }
    }
    const now = Date.now();
    const existing = this.memory.get(key);
    if (!existing || existing.expiresAt <= now) {
      this.memory.set(key, { value: "1", expiresAt: now + ttlSeconds * 1000 });
      return { count: 1, ttl: ttlSeconds };
    }
    const next = Number(existing.value) + 1;
    existing.value = String(next);
    return { count: next, ttl: Math.max(1, Math.ceil((existing.expiresAt - now) / 1000)) };
  }

  async setJson(key: string, value: unknown, ttlSeconds: number): Promise<void> {
    const raw = JSON.stringify(value);
    if (this.client) {
      try {
        await this.client.set(key, raw, "EX", ttlSeconds);
        return;
      } catch {
        // fall through
      }
    }
    this.memory.set(key, { value: raw, expiresAt: Date.now() + ttlSeconds * 1000 });
  }

  async getJson<T>(key: string): Promise<T | null> {
    if (this.client) {
      try {
        const raw = await this.client.get(key);
        if (raw) return JSON.parse(raw) as T;
      } catch {
        // fall through
      }
    }
    const existing = this.memory.get(key);
    if (!existing || existing.expiresAt <= Date.now()) return null;
    try {
      return JSON.parse(existing.value) as T;
    } catch {
      return null;
    }
  }

  async del(key: string): Promise<void> {
    if (this.client) {
      try {
        await this.client.del(key);
      } catch {
        // ignore
      }
    }
    this.memory.delete(key);
  }
}

@Global()
@Module({
  providers: [RedisService],
  exports: [RedisService],
})
export class RedisModule {}
