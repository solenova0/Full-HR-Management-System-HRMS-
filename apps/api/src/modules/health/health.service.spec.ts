import { HealthService } from "./health.service";

function makeService(options: { database?: "up" | "down"; redis?: boolean } = {}) {
  const prisma = {
    $queryRaw: jest.fn().mockImplementation(async () => {
      if (options.database === "down") throw new Error("database unavailable");
      return [{ "?column?": 1 }];
    }),
  };
  const redis = { ping: jest.fn().mockResolvedValue(options.redis ?? true) };
  const service = new HealthService(prisma as never, redis as never);
  return { service, prisma, redis };
}

describe("HealthService", () => {
  it("reports ok when database and redis dependencies respond", async () => {
    const { service, prisma, redis } = makeService();

    const result = await service.check();

    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
    expect(redis.ping).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({
      status: "ok",
      database: "up",
      redis: "up",
    });
    expect(new Date(result.timestamp).toISOString()).toBe(result.timestamp);
  });

  it("reports degraded when the database query fails", async () => {
    const { service } = makeService({ database: "down" });

    await expect(service.check()).resolves.toMatchObject({
      status: "degraded",
      database: "down",
      redis: "up",
    });
  });

  it("reports redis down while keeping database status independent", async () => {
    const { service } = makeService({ redis: false });

    await expect(service.check()).resolves.toMatchObject({
      status: "ok",
      database: "up",
      redis: "down",
    });
  });
});
