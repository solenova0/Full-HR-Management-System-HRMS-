import { timingSafeEqual } from "node:crypto";
import { Controller, Get, Req, Res } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { Request, Response } from "express";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { Public } from "../../common/decorators";
import { notFound, unauthorized } from "../../common/errors";
import { MetricsService } from "./metrics.service";

function tokensEqual(actual: string, expected: string): boolean {
  const actualBuffer = Buffer.from(actual, "utf8");
  const expectedBuffer = Buffer.from(expected, "utf8");
  if (actualBuffer.length !== expectedBuffer.length) return false;
  return timingSafeEqual(actualBuffer, expectedBuffer);
}

@ApiTags("Metrics")
@Public()
@Controller("metrics")
export class MetricsController {
  constructor(
    private readonly config: ConfigService,
    private readonly metrics: MetricsService,
  ) {}

  @Get()
  @ApiOperation({ summary: "Prometheus metrics exposition (token protected)" })
  async get(@Req() request: Request, @Res({ passthrough: true }) response: Response): Promise<string> {
    const enabled = ["true", "1", "yes", "on"].includes(
      (this.config.get<string>("METRICS_ENABLED") ?? "").trim().toLowerCase(),
    );
    const token = this.config.get<string>("METRICS_TOKEN") ?? "";
    if (!enabled || !token) throw notFound("METRICS_DISABLED", "Metrics endpoint is not enabled");

    const header = request.header("authorization") ?? "";
    if (!tokensEqual(header, `Bearer ${token}`)) {
      throw unauthorized("METRICS_UNAUTHORIZED", "A valid metrics bearer token is required");
    }

    const body = await this.metrics.render();
    response.setHeader("Content-Type", this.metrics.contentType);
    response.setHeader("Cache-Control", "no-store");
    return body;
  }
}
