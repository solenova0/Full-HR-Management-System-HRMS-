import { Injectable } from "@nestjs/common";
import { Counter, Gauge, Histogram, Registry, collectDefaultMetrics } from "prom-client";
import { PrismaService } from "../../common/prisma/prisma.service";
import { RedisService } from "../../common/redis/redis.service";

@Injectable()
export class MetricsService {
  private readonly registry = new Registry();
  private readonly httpRequests: Counter<"method" | "route" | "status">;
  private readonly httpDuration: Histogram<"method" | "route" | "status">;
  private readonly dbUp: Gauge<"service">;
  private readonly redisUp: Gauge<"service">;

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {
    this.registry.setDefaultLabels({ app: "hrms-api" });
    collectDefaultMetrics({ register: this.registry });
    this.httpRequests = new Counter({
      name: "http_requests_total",
      help: "Total number of HTTP requests handled by the API",
      labelNames: ["method", "route", "status"],
      registers: [this.registry],
    });
    this.httpDuration = new Histogram({
      name: "http_request_duration_seconds",
      help: "HTTP request duration in seconds",
      labelNames: ["method", "route", "status"],
      buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
      registers: [this.registry],
    });
    this.dbUp = new Gauge({
      name: "hrms_db_up",
      help: "Whether the PostgreSQL dependency is reachable (1 = up, 0 = down)",
      labelNames: ["service"],
      registers: [this.registry],
    });
    this.redisUp = new Gauge({
      name: "hrms_redis_up",
      help: "Whether the Redis dependency is reachable (1 = up, 0 = down)",
      labelNames: ["service"],
      registers: [this.registry],
    });
  }

  get contentType(): string {
    return this.registry.contentType;
  }

  observeHttp(method: string, route: string, status: number, durationSeconds: number): void {
    const labels = { method, route, status: String(status) };
    this.httpRequests.inc(labels);
    this.httpDuration.observe(labels, durationSeconds);
  }

  async render(): Promise<string> {
    let databaseUp = 0;
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      databaseUp = 1;
    } catch {
      databaseUp = 0;
    }
    const redisUp = (await this.redis.ping()) ? 1 : 0;
    this.dbUp.set({ service: "postgres" }, databaseUp);
    this.redisUp.set({ service: "redis" }, redisUp);
    return this.registry.metrics();
  }
}
