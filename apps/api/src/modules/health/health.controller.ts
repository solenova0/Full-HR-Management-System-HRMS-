import { Controller, Get, HttpStatus, Res } from "@nestjs/common";
import type { Response } from "express";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { Public } from "../../common/decorators";
import { HealthService } from "./health.service";

@ApiTags("Health")
@Public()
@Controller("health")
export class HealthController {
  constructor(private readonly health: HealthService) {}

  @Get()
  @ApiOperation({ summary: "Liveness and dependency health check" })
  async check() {
    return { data: await this.health.check() };
  }

  @Get("live")
  @ApiOperation({ summary: "Process liveness probe" })
  live() {
    return { data: { status: "ok", timestamp: new Date().toISOString() } };
  }

  @Get("ready")
  @ApiOperation({ summary: "Dependency readiness probe" })
  async ready(@Res({ passthrough: true }) res: Response) {
    const result = await this.health.check();
    res.status(result.status === "ok" ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE);
    return { data: result };
  }
}

@ApiTags("Health")
@Public()
@Controller("api/v1/health")
export class ApiHealthController {
  constructor(private readonly health: HealthService) {}

  @Get()
  @ApiOperation({ summary: "Liveness and dependency health check" })
  async check() {
    return { data: await this.health.check() };
  }

  @Get("live")
  @ApiOperation({ summary: "Process liveness probe" })
  live() {
    return { data: { status: "ok", timestamp: new Date().toISOString() } };
  }

  @Get("ready")
  @ApiOperation({ summary: "Dependency readiness probe" })
  async ready(@Res({ passthrough: true }) res: Response) {
    const result = await this.health.check();
    res.status(result.status === "ok" ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE);
    return { data: result };
  }
}
