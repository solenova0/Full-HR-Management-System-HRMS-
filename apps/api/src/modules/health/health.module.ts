import { Module } from "@nestjs/common";
import { HealthController, ApiHealthController } from "./health.controller";
import { HealthService } from "./health.service";

@Module({
  controllers: [HealthController, ApiHealthController],
  providers: [HealthService],
})
export class HealthModule {}
