import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { CurrentUser, RequirePermissions, type AuthUser } from "../../common/decorators";
import {
  CreateDepartmentDto,
  CreateHolidayDto,
  CreateLocationDto,
  CreatePositionDto,
  CreateScheduleDto,
  OrganizationListQueryDto,
  UpdateDepartmentDto,
  UpdateHolidayDto,
  UpdateLocationDto,
  UpdatePositionDto,
  UpdateScheduleDto,
} from "../../common/dto";
import { OrganizationService } from "./organization.service";

@ApiTags("Organization")
@ApiBearerAuth()
@Controller("organization")
export class OrganizationController {
  constructor(private readonly organization: OrganizationService) {}

  @RequirePermissions("organization:read")
  @Get("locations")
  listLocations(@CurrentUser() user: AuthUser, @Query() query: OrganizationListQueryDto) {
    return this.organization.listLocations(user, query);
  }

  @RequirePermissions("organization:manage")
  @Post("locations")
  @ApiOperation({ summary: "Create a location" })
  async createLocation(@CurrentUser() user: AuthUser, @Body() body: CreateLocationDto) {
    return { data: await this.organization.createLocation(user, body) };
  }

  @RequirePermissions("organization:manage")
  @Patch("locations/:id")
  async updateLocation(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: UpdateLocationDto,
  ) {
    return { data: await this.organization.updateLocation(user, id, body) };
  }

  @RequirePermissions("organization:manage")
  @Delete("locations/:id")
  async deleteLocation(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return { data: await this.organization.deleteLocation(user, id) };
  }

  @RequirePermissions("organization:read")
  @Get("departments")
  listDepartments(@CurrentUser() user: AuthUser, @Query() query: OrganizationListQueryDto) {
    return this.organization.listDepartments(user, query);
  }

  @RequirePermissions("organization:manage")
  @Post("departments")
  async createDepartment(@CurrentUser() user: AuthUser, @Body() body: CreateDepartmentDto) {
    return { data: await this.organization.createDepartment(user, body) };
  }

  @RequirePermissions("organization:manage")
  @Patch("departments/:id")
  async updateDepartment(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: UpdateDepartmentDto,
  ) {
    return { data: await this.organization.updateDepartment(user, id, body) };
  }

  @RequirePermissions("organization:manage")
  @Delete("departments/:id")
  async deleteDepartment(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return { data: await this.organization.deleteDepartment(user, id) };
  }

  @RequirePermissions("organization:read")
  @Get("positions")
  listPositions(@CurrentUser() user: AuthUser, @Query() query: OrganizationListQueryDto) {
    return this.organization.listPositions(user, query);
  }

  @RequirePermissions("organization:manage")
  @Post("positions")
  async createPosition(@CurrentUser() user: AuthUser, @Body() body: CreatePositionDto) {
    return { data: await this.organization.createPosition(user, body) };
  }

  @RequirePermissions("organization:manage")
  @Patch("positions/:id")
  async updatePosition(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: UpdatePositionDto,
  ) {
    return { data: await this.organization.updatePosition(user, id, body) };
  }

  @RequirePermissions("organization:manage")
  @Delete("positions/:id")
  async deletePosition(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return { data: await this.organization.deletePosition(user, id) };
  }

  @RequirePermissions("schedule:read")
  @Get("schedules")
  async listSchedules(@CurrentUser() user: AuthUser) {
    return { data: await this.organization.listSchedules(user) };
  }

  @RequirePermissions("schedule:manage")
  @Post("schedules")
  async createSchedule(@CurrentUser() user: AuthUser, @Body() body: CreateScheduleDto) {
    return { data: await this.organization.createSchedule(user, body) };
  }

  @RequirePermissions("schedule:manage")
  @Patch("schedules/:id")
  async updateSchedule(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: UpdateScheduleDto,
  ) {
    return { data: await this.organization.updateSchedule(user, id, body) };
  }

  @RequirePermissions("schedule:manage")
  @Delete("schedules/:id")
  async deleteSchedule(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return { data: await this.organization.deleteSchedule(user, id) };
  }

  @RequirePermissions("organization:read")
  @Get("holidays")
  listHolidays(@CurrentUser() user: AuthUser, @Query() query: OrganizationListQueryDto) {
    return this.organization.listHolidays(user, query);
  }

  @RequirePermissions("organization:manage")
  @Post("holidays")
  async createHoliday(@CurrentUser() user: AuthUser, @Body() body: CreateHolidayDto) {
    return { data: await this.organization.createHoliday(user, body) };
  }

  @RequirePermissions("organization:manage")
  @Patch("holidays/:id")
  async updateHoliday(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: UpdateHolidayDto,
  ) {
    return { data: await this.organization.updateHoliday(user, id, body) };
  }

  @RequirePermissions("organization:manage")
  @Delete("holidays/:id")
  async deleteHoliday(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return { data: await this.organization.deleteHoliday(user, id) };
  }
}
