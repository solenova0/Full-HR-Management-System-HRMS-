import type { ConfigService } from "@nestjs/config";
import { buildRedisConnection, queuePrefix, workerConcurrency } from "./queue.config";

function config(values: Record<string, string | undefined> = {}): ConfigService {
  return { get: jest.fn((key: string) => values[key]) } as unknown as ConfigService;
}

describe("worker queue configuration", () => {
  it("builds producer connections from defaults and full redis URLs", () => {
    expect(buildRedisConnection(config(), "producer")).toEqual({
      host: "localhost",
      port: 56379,
      enableReadyCheck: false,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      connectTimeout: 3_000,
    });

    expect(buildRedisConnection(config({ REDIS_URL: "redis://user:p%40ss@redis.internal:6380/4" }), "producer")).toEqual({
      host: "redis.internal",
      port: 6380,
      username: "user",
      password: "p@ss",
      db: 4,
      enableReadyCheck: false,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      connectTimeout: 3_000,
    });

    expect(buildRedisConnection(config({ REDIS_URL: "rediss://redis.internal" }), "worker")).toEqual({
      host: "redis.internal",
      port: 6379,
      tls: {},
      enableReadyCheck: false,
      maxRetriesPerRequest: null,
    });
  });

  it("rejects malformed redis URLs, protocols, ports, and database numbers", () => {
    expect(() => buildRedisConnection(config({ REDIS_URL: "not a url" }), "worker")).toThrow("Invalid REDIS_URL");
    expect(() => buildRedisConnection(config({ REDIS_URL: "http://localhost:6379" }), "producer")).toThrow("Unsupported REDIS_URL protocol: http:");
    expect(() => buildRedisConnection(config({ REDIS_URL: "redis://localhost:0" }), "producer")).toThrow("Invalid REDIS_URL port");
    expect(() => buildRedisConnection(config({ REDIS_URL: "redis://localhost:6379/not-a-db" }), "worker")).toThrow(
      "Invalid REDIS_URL database",
    );
  });

  it("normalizes queue prefixes and clamps worker concurrency", () => {
    expect(queuePrefix(config())).toBe("hrms");
    expect(queuePrefix(config({ QUEUE_PREFIX: "  " }))).toBe("hrms");
    expect(queuePrefix(config({ QUEUE_PREFIX: " staging " }))).toBe("staging");

    expect(workerConcurrency(config())).toBe(5);
    expect(workerConcurrency(config({ WORKER_CONCURRENCY: "12" }))).toBe(12);
    expect(workerConcurrency(config({ WORKER_CONCURRENCY: "500" }))).toBe(100);
    expect(workerConcurrency(config({ WORKER_CONCURRENCY: "0" }))).toBe(5);
    expect(workerConcurrency(config({ WORKER_CONCURRENCY: "2.5" }))).toBe(5);
    expect(workerConcurrency(config({ WORKER_CONCURRENCY: "abc" }))).toBe(5);
  });
});
