import { HttpException } from "@nestjs/common";
import type { ConfigService } from "@nestjs/config";
import type { Request, Response } from "express";
import { MetricsController } from "./metrics.controller";
import { MetricsService } from "./metrics.service";

function config(values: Record<string, string>): ConfigService {
  return { get: (key: string) => values[key] } as unknown as ConfigService;
}

function response(): Response {
  const headers = new Map<string, string>();
  return {
    setHeader: (name: string, value: string) => {
      headers.set(name, value);
      return undefined;
    },
    getHeader: (name: string) => headers.get(name),
    headers,
  } as unknown as Response;
}

function request(authorization?: string): Request {
  return { header: (name: string) => (name.toLowerCase() === "authorization" ? authorization : undefined) } as unknown as Request;
}

async function expectHttpError(promise: Promise<unknown>, status: number, code: string): Promise<void> {
  try {
    await promise;
    throw new Error("Expected HTTP error");
  } catch (error) {
    expect(error).toBeInstanceOf(HttpException);
    expect((error as HttpException).getStatus()).toBe(status);
    expect((error as HttpException).getResponse()).toMatchObject({ code });
  }
}

describe("MetricsController", () => {
  const prisma = { $queryRaw: jest.fn().mockResolvedValue([{ "?column?": 1 }]) };
  const redis = { ping: jest.fn().mockResolvedValue(true) };
  const metrics = new MetricsService(prisma as never, redis as never);
  metrics.observeHttp("GET", "/api/v1/employees", 200, 0.12);

  it("hides the endpoint when disabled or token is missing", async () => {
    const controller = new MetricsController(config({ METRICS_ENABLED: "false", METRICS_TOKEN: "secret" }), metrics);
    await expectHttpError(controller.get(request("Bearer secret"), response()), 404, "METRICS_DISABLED");
    const noToken = new MetricsController(config({ METRICS_ENABLED: "true" }), metrics);
    await expectHttpError(noToken.get(request("Bearer secret"), response()), 404, "METRICS_DISABLED");
  });

  it("rejects a bad bearer token", async () => {
    const controller = new MetricsController(config({ METRICS_ENABLED: "true", METRICS_TOKEN: "secret" }), metrics);
    await expectHttpError(controller.get(request("Bearer wrong"), response()), 401, "METRICS_UNAUTHORIZED");
  });

  it("returns Prometheus exposition with dependency gauges", async () => {
    const controller = new MetricsController(config({ METRICS_ENABLED: "true", METRICS_TOKEN: "secret" }), metrics);
    const res = response();
    const body = await controller.get(request("Bearer secret"), res);
    expect(res.getHeader("Content-Type")).toContain("text/plain");
    expect(body).toContain("http_requests_total");
    expect(body).toContain("http_request_duration_seconds");
    expect(body).toMatch(/hrms_db_up\{[^}]*service="postgres"[^}]*\} 1/);
    expect(body).toMatch(/hrms_redis_up\{[^}]*service="redis"[^}]*\} 1/);
  });
});
