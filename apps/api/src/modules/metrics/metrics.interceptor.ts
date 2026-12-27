import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from "@nestjs/common";
import type { Request, Response } from "express";
import { Observable } from "rxjs";
import { MetricsService } from "./metrics.service";

@Injectable()
export class MetricsInterceptor implements NestInterceptor {
  constructor(private readonly metrics: MetricsService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== "http") return next.handle();
    const http = context.switchToHttp();
    const request = http.getRequest<Request & { route?: { path?: string } }>();
    const response = http.getResponse<Response>();
    const startedAt = process.hrtime.bigint();

    response.once("finish", () => {
      const rawPath = (request.originalUrl ?? request.path ?? "").split("?")[0] ?? "";
      if (rawPath === "/metrics" || rawPath.startsWith("/health") || rawPath.startsWith("/api/v1/health")) {
        return;
      }
      const route = typeof request.route?.path === "string" && request.route.path.length > 0 ? request.route.path : "unmatched";
      const durationSeconds = Number(process.hrtime.bigint() - startedAt) / 1_000_000_000;
      this.metrics.observeHttp(request.method, route, response.statusCode, durationSeconds);
    });

    return next.handle();
  }
}
