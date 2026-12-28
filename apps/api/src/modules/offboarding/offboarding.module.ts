import { Module } from "@nestjs/common";
import { PayrollModule } from "../payroll/payroll.module";
import { OffboardingController } from "./offboarding.controller";
import { OffboardingService } from "./offboarding.service";

@Module({
  imports: [PayrollModule],
  controllers: [OffboardingController],
  providers: [OffboardingService],
  exports: [OffboardingService],
})
export class OffboardingModule {}
