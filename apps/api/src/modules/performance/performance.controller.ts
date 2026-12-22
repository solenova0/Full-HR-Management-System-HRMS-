import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { CurrentUser, RequirePermissions, type AuthUser } from "../../common/decorators";
import {
  CreateGoalDto,
  CreatePerformanceCycleDto,
  CreatePerformanceReviewDto,
  SubmitReviewDto,
  TalentListQueryDto,
  UpdateGoalDto,
  UpdatePerformanceCycleDto,
} from "../../common/dto";
import { PerformanceService } from "./performance.service";

@ApiTags("Performance")
@ApiBearerAuth()
@Controller("performance")
export class PerformanceController {
  constructor(private readonly performance: PerformanceService) {}

  @RequirePermissions("performance:read_self")
  @Get("cycles")
  listCycles(@CurrentUser() user: AuthUser, @Query() query: TalentListQueryDto) {
    return this.performance.listCycles(user, query);
  }

  @RequirePermissions("performance:manage")
  @Post("cycles")
  async createCycle(@CurrentUser() user: AuthUser, @Body() body: CreatePerformanceCycleDto) {
    return { data: await this.performance.createCycle(user, body) };
  }

  @RequirePermissions("performance:read_self")
  @Get("cycles/:id")
  async getCycle(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return { data: await this.performance.getCycle(user, id) };
  }

  @RequirePermissions("performance:manage")
  @Patch("cycles/:id")
  async updateCycle(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: UpdatePerformanceCycleDto,
  ) {
    return { data: await this.performance.updateCycle(user, id, body) };
  }

  @RequirePermissions("performance:manage")
  @Delete("cycles/:id")
  async deleteCycle(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return { data: await this.performance.deleteCycle(user, id) };
  }

  @RequirePermissions("performance:read_self")
  @Get("goals")
  listGoals(@CurrentUser() user: AuthUser, @Query() query: TalentListQueryDto) {
    return this.performance.listGoals(user, query);
  }

  @RequirePermissions("performance:manage")
  @Post("goals")
  async createGoal(@CurrentUser() user: AuthUser, @Body() body: CreateGoalDto) {
    return { data: await this.performance.createGoal(user, body) };
  }

  @RequirePermissions("performance:read_self")
  @Get("goals/:id")
  async getGoal(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return { data: await this.performance.getGoal(user, id) };
  }

  @RequirePermissions("performance:read_self")
  @Patch("goals/:id")
  @ApiOperation({ summary: "Update a goal; employees may update progress or status of their own goals" })
  async updateGoal(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: UpdateGoalDto,
  ) {
    return { data: await this.performance.updateGoal(user, id, body) };
  }

  @RequirePermissions("performance:manage")
  @Delete("goals/:id")
  async deleteGoal(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return { data: await this.performance.deleteGoal(user, id) };
  }

  @RequirePermissions("performance:read_self")
  @Get("reviews")
  listReviews(@CurrentUser() user: AuthUser, @Query() query: TalentListQueryDto) {
    return this.performance.listReviews(user, query);
  }

  @RequirePermissions("performance:manage")
  @Post("reviews")
  async createReview(@CurrentUser() user: AuthUser, @Body() body: CreatePerformanceReviewDto) {
    return { data: await this.performance.createReview(user, body) };
  }

  @RequirePermissions("performance:read_self")
  @Get("reviews/:id")
  async getReview(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return { data: await this.performance.getReview(user, id) };
  }

  @RequirePermissions("performance:read_self")
  @Patch("reviews/:id")
  @ApiOperation({ summary: "Save, submit, or finalize a performance review" })
  async updateReview(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: SubmitReviewDto,
  ) {
    return { data: await this.performance.updateReview(user, id, body) };
  }

  @RequirePermissions("performance:manage")
  @Delete("reviews/:id")
  async deleteReview(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return { data: await this.performance.deleteReview(user, id) };
  }
}
