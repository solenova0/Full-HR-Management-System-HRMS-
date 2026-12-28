import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Put, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { CurrentUser, RequirePermissions, type AuthUser } from "../../common/decorators";
import {
  CreateOffboardingDto,
  FinalSettlementAdjustmentDto,
  OffboardingTaskUpdateDto,
  RecordExitInterviewDto,
  TalentListQueryDto,
} from "../../common/dto";
import { OffboardingService } from "./offboarding.service";

@ApiTags("Offboarding")
@ApiBearerAuth()
@Controller("offboarding")
export class OffboardingController {
  constructor(private readonly offboarding: OffboardingService) {}

  @RequirePermissions("onboarding:read")
  @Get("instances")
  listInstances(@CurrentUser() user: AuthUser, @Query() query: TalentListQueryDto) {
    return this.offboarding.listInstances(user, query);
  }

  @RequirePermissions("onboarding:manage")
  @Post("instances")
  async createInstance(@CurrentUser() user: AuthUser, @Body() body: CreateOffboardingDto) {
    return { data: await this.offboarding.createInstance(user, body) };
  }

  @RequirePermissions("onboarding:read")
  @Get("instances/:id")
  async getInstance(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return { data: await this.offboarding.getInstance(user, id) };
  }

  @RequirePermissions("onboarding:read")
  @Patch("instances/:id/tasks/:taskId")
  @ApiOperation({ summary: "Update an offboarding task status" })
  async updateTask(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Param("taskId", new ParseUUIDPipe()) taskId: string,
    @Body() body: OffboardingTaskUpdateDto,
  ) {
    return { data: await this.offboarding.updateTask(user, id, taskId, body) };
  }

  @RequirePermissions("onboarding:manage")
  @Put("instances/:id/exit-interview")
  @ApiOperation({ summary: "Record or update an offboarding exit interview" })
  async recordExitInterview(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: RecordExitInterviewDto,
  ) {
    return { data: await this.offboarding.recordExitInterview(user, id, body) };
  }

  @RequirePermissions("payroll:read_all")
  @Get("instances/:id/final-settlement")
  @ApiOperation({ summary: "Get offboarding final settlement payroll adjustments and eligible runs" })
  async getFinalSettlement(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return { data: await this.offboarding.getFinalSettlement(user, id) };
  }

  @RequirePermissions("payroll:manage")
  @Post("instances/:id/final-settlement")
  @ApiOperation({ summary: "Add a final settlement payroll adjustment to an offboarding instance" })
  async createFinalSettlementAdjustment(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: FinalSettlementAdjustmentDto,
  ) {
    return { data: await this.offboarding.createFinalSettlementAdjustment(user, id, body) };
  }

  @RequirePermissions("payroll:manage")
  @Delete("instances/:id/final-settlement/adjustments/:adjustmentId")
  @ApiOperation({ summary: "Remove a final settlement payroll adjustment from an offboarding instance" })
  async deleteFinalSettlementAdjustment(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Param("adjustmentId", new ParseUUIDPipe()) adjustmentId: string,
  ) {
    return { data: await this.offboarding.deleteFinalSettlementAdjustment(user, id, adjustmentId) };
  }
}
