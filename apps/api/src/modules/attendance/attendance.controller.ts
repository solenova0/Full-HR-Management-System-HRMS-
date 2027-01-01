import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { CurrentUser, RequireAnyPermission, RequirePermissions, type AuthUser } from "../../common/decorators";
import {
  AttendanceAdjustmentDecisionDto,
  AttendanceAdjustmentDto,
  AttendanceCheckInDto,
  AttendanceCheckOutDto,
  AttendanceListQueryDto,
  PaginationQueryDto,
} from "../../common/dto";
import { AttendanceService } from "./attendance.service";

@ApiTags("Attendance")
@ApiBearerAuth()
@Controller("attendance")
export class AttendanceController {
  constructor(private readonly attendance: AttendanceService) {}

  @RequireAnyPermission("attendance:read_self", "attendance:read_team", "attendance:read_all", "attendance:manage")
  @Post("check-in")
  @ApiOperation({ summary: "Check in an employee" })
  async checkIn(@CurrentUser() user: AuthUser, @Body() body: AttendanceCheckInDto) {
    return { data: await this.attendance.checkIn(user, body) };
  }

  @RequireAnyPermission("attendance:read_self", "attendance:read_team", "attendance:read_all", "attendance:manage")
  @Post("check-out")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Check out an employee" })
  async checkOut(@CurrentUser() user: AuthUser, @Body() body: AttendanceCheckOutDto) {
    return { data: await this.attendance.checkOut(user, body) };
  }

  @RequireAnyPermission("attendance:read_self", "attendance:read_team", "attendance:read_all", "attendance:manage")
  @Get()
  list(@CurrentUser() user: AuthUser, @Query() query: AttendanceListQueryDto) {
    return this.attendance.list(user, query);
  }

  @RequireAnyPermission("attendance:read_self", "attendance:read_team", "attendance:read_all", "attendance:manage")
  @Get("today")
  async today(@CurrentUser() user: AuthUser) {
    return { data: await this.attendance.today(user) };
  }

  @RequireAnyPermission("attendance:read_self", "attendance:read_team", "attendance:read_all", "attendance:manage")
  @Get("summaries")
  summaries(@CurrentUser() user: AuthUser, @Query() query: AttendanceListQueryDto) {
    return this.attendance.summaries(user, query);
  }

  @RequireAnyPermission("attendance:read_self", "attendance:read_team", "attendance:read_all", "attendance:manage")
  @Post("adjustments")
  @ApiOperation({ summary: "Request an attendance adjustment" })
  async requestAdjustment(@CurrentUser() user: AuthUser, @Body() body: AttendanceAdjustmentDto) {
    return { data: await this.attendance.requestAdjustment(user, body) };
  }

  @RequireAnyPermission("attendance:read_self", "attendance:read_team", "attendance:read_all", "attendance:manage")
  @Get("adjustments")
  listAdjustments(
    @CurrentUser() user: AuthUser,
    @Query() query: PaginationQueryDto,
    @Query("status") status?: string,
  ) {
    return this.attendance.listAdjustments(user, query, status);
  }

  @RequirePermissions("attendance:approve")
  @Post("adjustments/:id/decision")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Approve or reject an attendance adjustment" })
  async decideAdjustment(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: AttendanceAdjustmentDecisionDto,
  ) {
    return { data: await this.attendance.decideAdjustment(user, id, body) };
  }
}
