import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../common/prisma/prisma.service";
import { RedisService } from "../../common/redis/redis.service";

@Injectable()
export class HealthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  async check() {
    let database = false;
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      database = true;
    } catch {
      database = false;
    }
    const cache = await this.redis.ping();
    return {
      status: database ? "ok" : "degraded",
      database: database ? "up" : "down",
      redis: cache ? "up" : "down",
      timestamp: new Date().toISOString(),
    };
  }
}
