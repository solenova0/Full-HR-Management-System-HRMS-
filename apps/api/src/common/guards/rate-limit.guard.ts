import { CanActivate, ExecutionContext, Injectable } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Request, Response } from "express";
import { RATE_LIMIT_KEY, type RateLimitOptions } from "../decorators";
import { tooManyRequests } from "../errors";
import { RedisService } from "../redis/redis.service";
import { sha256Hex } from "../utils";

@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly redis: RedisService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const options = this.reflector.getAllAndOverride<RateLimitOptions>(RATE_LIMIT_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!options) return true;
    const http = context.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();
    const ip = request.ip || request.socket.remoteAddress || "unknown";
    const route = `${request.method}:${request.baseUrl}${request.path}`;
    const key = `hrms:rate:${sha256Hex(`${route}:${ip}`).slice(0, 40)}`;
    const result = await this.redis.incrementWithTtl(key, options.windowSeconds);
    if (result.count > options.limit) {
      response.setHeader("Retry-After", String(result.ttl));
      throw tooManyRequests("RATE_LIMITED", "Too many requests. Please try again later.");
    }
    return true;
  }
}
