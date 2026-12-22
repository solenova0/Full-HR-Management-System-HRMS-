import type { ConnectionOptions } from "bullmq";
import type { ConfigService } from "@nestjs/config";

export type RedisConnectionMode = "producer" | "worker";

export function buildRedisConnection(config: ConfigService, mode: RedisConnectionMode): ConnectionOptions {
  const rawUrl = config.get<string>("REDIS_URL") ?? "redis://localhost:56379";
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error(`Invalid REDIS_URL: ${rawUrl}`);
  }
  if (url.protocol !== "redis:" && url.protocol !== "rediss:") {
    throw new Error(`Unsupported REDIS_URL protocol: ${url.protocol}`);
  }
  const port = url.port ? Number(url.port) : 6379;
  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error(`Invalid REDIS_URL port: ${url.port}`);
  }
  const dbPath = url.pathname.replace(/^\//, "");
  const db = dbPath ? Number(dbPath) : undefined;
  if (db !== undefined && (!Number.isInteger(db) || db < 0)) {
    throw new Error(`Invalid REDIS_URL database: ${dbPath}`);
  }

  const base: Record<string, unknown> = {
    host: url.hostname,
    port,
    enableReadyCheck: false,
  };
  if (url.username) base.username = decodeURIComponent(url.username);
  if (url.password) base.password = decodeURIComponent(url.password);
  if (db !== undefined) base.db = db;
  if (url.protocol === "rediss:") base.tls = {};

  if (mode === "worker") {
    base.maxRetriesPerRequest = null;
    return base as ConnectionOptions;
  }

  base.maxRetriesPerRequest = 1;
  base.enableOfflineQueue = false;
  base.connectTimeout = 3_000;
  return base as ConnectionOptions;
}

export function queuePrefix(config: ConfigService): string {
  return config.get<string>("QUEUE_PREFIX")?.trim() || "hrms";
}

export function workerConcurrency(config: ConfigService): number {
  const value = Number(config.get<string>("WORKER_CONCURRENCY") ?? 5);
  return Number.isInteger(value) && value > 0 ? Math.min(value, 100) : 5;
}
