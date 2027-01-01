import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { CurrentUser, RequireAnyPermission, RequirePermissions, type AuthUser } from "../../common/decorators";
import {
  CreateLeavePolicyDto,
  CreateLeaveRequestDto,
  CreateLeaveTypeDto,
  LeaveBalanceQueryDto,
  LeaveDecisionDto,
  LeaveListQueryDto,
  UpdateLeavePolicyDto,
  UpdateLeaveTypeDto,
} from "../../common/dto";
import { LeaveService } from "./leave.service";

@ApiTags("Leave")
@ApiBearerAuth()
@Controller("leave")
export class LeaveController {
  constructor(private readonly leave: LeaveService) {}

  @RequireAnyPermission("leave:read_self", "leave:read_team", "leave:read_all", "leave:manage", "leave:request")
  @Get("types")
  async listTypes(@CurrentUser() user: AuthUser) {
    return { data: await this.leave.listTypes(user) };
  }

  @RequirePermissions("leave:manage")
  @Post("types")
  async createType(@CurrentUser() user: AuthUser, @Body() body: CreateLeaveTypeDto) {
    return { data: await this.leave.createType(user, body) };
  }

  @RequirePermissions("leave:manage")
  @Patch("types/:id")
  async updateType(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: UpdateLeaveTypeDto,
  ) {
    return { data: await this.leave.updateType(user, id, body) };
  }

  @RequirePermissions("leave:manage")
  @Delete("types/:id")
  async deleteType(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return { data: await this.leave.deleteType(user, id) };
  }

  @RequireAnyPermission("leave:read_self", "leave:read_team", "leave:read_all", "leave:manage", "leave:request")
  @Get("policies")
  async listPolicies(@CurrentUser() user: AuthUser) {
    return { data: await this.leave.listPolicies(user) };
  }

  @RequirePermissions("leave:manage")
  @Post("policies")
  async createPolicy(@CurrentUser() user: AuthUser, @Body() body: CreateLeavePolicyDto) {
    return { data: await this.leave.createPolicy(user, body) };
  }

  @RequirePermissions("leave:manage")
  @Patch("policies/:id")
  async updatePolicy(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: UpdateLeavePolicyDto,
  ) {
    return { data: await this.leave.updatePolicy(user, id, body) };
  }

  @RequirePermissions("leave:manage")
  @Delete("policies/:id")
  async deletePolicy(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return { data: await this.leave.deletePolicy(user, id) };
  }

  @RequireAnyPermission("leave:read_self", "leave:read_team", "leave:read_all", "leave:manage")
  @Get("balances")
  async balances(@CurrentUser() user: AuthUser, @Query() query: LeaveBalanceQueryDto) {
    return { data: await this.leave.balances(user, query) };
  }

  @RequirePermissions("leave:request")
  @Post("requests")
  @ApiOperation({ summary: "Submit a leave request" })
  async createRequest(@CurrentUser() user: AuthUser, @Body() body: CreateLeaveRequestDto) {
    return { data: await this.leave.createRequest(user, body) };
  }

  @RequireAnyPermission("leave:read_self", "leave:read_team", "leave:read_all", "leave:manage", "leave:request")
  @Get("requests")
  listRequests(@CurrentUser() user: AuthUser, @Query() query: LeaveListQueryDto) {
    return this.leave.listRequests(user, query);
  }

  @RequireAnyPermission("leave:read_self", "leave:read_team", "leave:read_all", "leave:manage", "leave:request")
  @Get("requests/:id")
  async getRequest(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return { data: await this.leave.getRequest(user, id) };
  }

  @RequirePermissions("leave:approve")
  @Post("requests/:id/decision")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Approve or reject a leave request" })
  async decideRequest(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: LeaveDecisionDto,
  ) {
    return { data: await this.leave.decideRequest(user, id, body) };
  }

  @RequireAnyPermission("leave:read_self", "leave:request", "leave:read_team", "leave:read_all", "leave:manage", "leave:approve")
  @Post("requests/:id/cancel")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Cancel a leave request" })
  async cancelRequest(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return { data: await this.leave.cancelRequest(user, id) };
  }
}
