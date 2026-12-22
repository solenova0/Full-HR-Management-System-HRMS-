import { Controller, Get } from "@nestjs/common";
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
}
