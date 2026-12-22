import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { CurrentUser, RequirePermissions, type AuthUser } from "../../common/decorators";
import {
  BankAccountDto,
  ChangeEmploymentDto,
  CreateEmployeeDto,
  EmergencyContactDto,
  EmployeeListQueryDto,
  TerminateEmployeeDto,
  UpdateEmployeeDto,
} from "../../common/dto";
import { EmployeesService } from "./employees.service";

@ApiTags("Employees")
@ApiBearerAuth()
@Controller("employees")
export class EmployeesController {
  constructor(private readonly employees: EmployeesService) {}

  @Get("me")
  @ApiOperation({ summary: "Get the authenticated user's employee profile" })
  async me(@CurrentUser() user: AuthUser) {
    return { data: await this.employees.getMe(user) };
  }

  @RequirePermissions("employee:read")
  @Get()
  list(@CurrentUser() user: AuthUser, @Query() query: EmployeeListQueryDto) {
    return this.employees.list(user, query);
  }

  @RequirePermissions("employee:create")
  @Post()
  @ApiOperation({ summary: "Create an employee" })
  async create(@CurrentUser() user: AuthUser, @Body() body: CreateEmployeeDto) {
    return { data: await this.employees.create(user, body) };
  }

  @RequirePermissions("employee:read")
  @Get(":id")
  async getOne(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return { data: await this.employees.getById(user, id) };
  }

  @RequirePermissions("employee:update")
  @Patch(":id")
  async update(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: UpdateEmployeeDto,
  ) {
    return { data: await this.employees.update(user, id, body) };
  }

  @RequirePermissions("employee:archive")
  @Delete(":id")
  async archive(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return { data: await this.employees.archive(user, id) };
  }

  @RequirePermissions("employee:archive")
  @Post(":id/terminate")
  async terminate(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: TerminateEmployeeDto,
  ) {
    return { data: await this.employees.terminate(user, id, body) };
  }

  @RequirePermissions("employee:update")
  @Post(":id/change-employment")
  async changeEmployment(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: ChangeEmploymentDto,
  ) {
    return { data: await this.employees.changeEmployment(user, id, body) };
  }

  @RequirePermissions("employee:update")
  @Post(":id/emergency-contacts")
  async addEmergencyContact(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: EmergencyContactDto,
  ) {
    return { data: await this.employees.addEmergencyContact(user, id, body) };
  }

  @RequirePermissions("employee:update")
  @Delete(":id/emergency-contacts/:contactId")
  async deleteEmergencyContact(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Param("contactId", new ParseUUIDPipe()) contactId: string,
  ) {
    return { data: await this.employees.deleteEmergencyContact(user, id, contactId) };
  }

  @RequirePermissions("employee:read")
  @Get(":id/bank-accounts")
  async listBankAccounts(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return { data: await this.employees.listBankAccounts(user, id) };
  }

  @RequirePermissions("employee:update")
  @Post(":id/bank-accounts")
  async addBankAccount(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: BankAccountDto,
  ) {
    return { data: await this.employees.addBankAccount(user, id, body) };
  }

  @RequirePermissions("employee:update")
  @Delete(":id/bank-accounts/:accountId")
  async deleteBankAccount(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Param("accountId", new ParseUUIDPipe()) accountId: string,
  ) {
    return { data: await this.employees.deleteBankAccount(user, id, accountId) };
  }
}
