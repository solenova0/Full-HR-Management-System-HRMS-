import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Put, Query, Res } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import type { Response } from "express";
import { CurrentUser, RequirePermissions, type AuthUser } from "../../common/decorators";
import {
  CreatePayrollPeriodDto,
  CreatePayrollRunDto,
  CreateSalaryAssignmentDto,
  CreateSalaryComponentDto,
  CreateSalaryStructureDto,
  PayrollAdjustmentDto,
  PayrollListQueryDto,
  PayrollRulesDto,
  PayrollRunDecisionDto,
  PayslipListQueryDto,
  UpdateSalaryAssignmentDto,
  UpdateSalaryComponentDto,
  UpdateSalaryStructureDto,
} from "../../common/dto";
import { PayrollService } from "./payroll.service";

@ApiTags("Payroll")
@ApiBearerAuth()
@Controller("payroll")
export class PayrollController {
  constructor(private readonly payroll: PayrollService) {}

  @RequirePermissions("payroll:read_all")
  @Get("rules")
  async getRules(@CurrentUser() user: AuthUser) {
    return { data: await this.payroll.getRules(user) };
  }

  @RequirePermissions("payroll:manage")
  @Put("rules")
  @ApiOperation({ summary: "Update and version payroll rules" })
  async updateRules(@CurrentUser() user: AuthUser, @Body() body: PayrollRulesDto) {
    return { data: await this.payroll.updateRules(user, body) };
  }

  @RequirePermissions("payroll:read_all")
  @Get("components")
  listComponents(@CurrentUser() user: AuthUser, @Query() query: PayrollListQueryDto) {
    return this.payroll.listComponents(user, query);
  }

  @RequirePermissions("payroll:manage")
  @Post("components")
  async createComponent(@CurrentUser() user: AuthUser, @Body() body: CreateSalaryComponentDto) {
    return { data: await this.payroll.createComponent(user, body) };
  }

  @RequirePermissions("payroll:manage")
  @Patch("components/:id")
  async updateComponent(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: UpdateSalaryComponentDto,
  ) {
    return { data: await this.payroll.updateComponent(user, id, body) };
  }

  @RequirePermissions("payroll:manage")
  @Delete("components/:id")
  async deleteComponent(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return { data: await this.payroll.deleteComponent(user, id) };
  }

  @RequirePermissions("payroll:read_all")
  @Get("structures")
  listStructures(@CurrentUser() user: AuthUser, @Query() query: PayrollListQueryDto) {
    return this.payroll.listStructures(user, query);
  }

  @RequirePermissions("payroll:manage")
  @Post("structures")
  async createStructure(@CurrentUser() user: AuthUser, @Body() body: CreateSalaryStructureDto) {
    return { data: await this.payroll.createStructure(user, body) };
  }

  @RequirePermissions("payroll:manage")
  @Patch("structures/:id")
  async updateStructure(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: UpdateSalaryStructureDto,
  ) {
    return { data: await this.payroll.updateStructure(user, id, body) };
  }

  @RequirePermissions("payroll:manage")
  @Delete("structures/:id")
  async deleteStructure(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return { data: await this.payroll.deleteStructure(user, id) };
  }

  @RequirePermissions("payroll:read_self")
  @Get("assignments")
  listAssignments(@CurrentUser() user: AuthUser, @Query() query: PayrollListQueryDto) {
    return this.payroll.listAssignments(user, query);
  }

  @RequirePermissions("payroll:manage")
  @Post("assignments")
  async createAssignment(@CurrentUser() user: AuthUser, @Body() body: CreateSalaryAssignmentDto) {
    return { data: await this.payroll.createAssignment(user, body) };
  }

  @RequirePermissions("payroll:manage")
  @Patch("assignments/:id")
  async updateAssignment(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: UpdateSalaryAssignmentDto,
  ) {
    return { data: await this.payroll.updateAssignment(user, id, body) };
  }

  @RequirePermissions("payroll:manage")
  @Delete("assignments/:id")
  @ApiOperation({ summary: "Cancel an active salary assignment" })
  async cancelAssignment(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return { data: await this.payroll.cancelAssignment(user, id) };
  }

  @RequirePermissions("payroll:read_all")
  @Get("periods")
  listPeriods(@CurrentUser() user: AuthUser, @Query() query: PayrollListQueryDto) {
    return this.payroll.listPeriods(user, query);
  }

  @RequirePermissions("payroll:manage")
  @Post("periods")
  async createPeriod(@CurrentUser() user: AuthUser, @Body() body: CreatePayrollPeriodDto) {
    return { data: await this.payroll.createPeriod(user, body) };
  }

  @RequirePermissions("payroll:manage")
  @Post("periods/:id/close")
  @HttpCode(HttpStatus.OK)
  async closePeriod(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return { data: await this.payroll.closePeriod(user, id) };
  }

  @RequirePermissions("payroll:read_all")
  @Get("runs")
  listRuns(@CurrentUser() user: AuthUser, @Query() query: PayrollListQueryDto) {
    return this.payroll.listRuns(user, query);
  }

  @RequirePermissions("payroll:manage")
  @Post("runs")
  async createRun(@CurrentUser() user: AuthUser, @Body() body: CreatePayrollRunDto) {
    return { data: await this.payroll.createRun(user, body) };
  }

  @RequirePermissions("payroll:read_all")
  @Get("runs/:id")
  async getRun(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return { data: await this.payroll.getRun(user, id) };
  }

  @RequirePermissions("payroll:manage")
  @Post("runs/:id/calculate")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Calculate payroll for a run" })
  async calculateRun(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return { data: await this.payroll.calculateRun(user, id) };
  }

  @RequirePermissions("payroll:manage")
  @Post("runs/:id/submit")
  @HttpCode(HttpStatus.OK)
  async submitRun(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: PayrollRunDecisionDto,
  ) {
    return { data: await this.payroll.submitRun(user, id, body) };
  }

  @RequirePermissions("payroll:approve")
  @Post("runs/:id/approve")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Approve a payroll run" })
  async approveRun(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: PayrollRunDecisionDto,
  ) {
    return { data: await this.payroll.approveRun(user, id, body) };
  }

  @RequirePermissions("payroll:finalize")
  @Post("runs/:id/finalize")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Finalize a payroll run and issue payslips" })
  async finalizeRun(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: PayrollRunDecisionDto,
  ) {
    return { data: await this.payroll.finalizeRun(user, id, body) };
  }

  @RequirePermissions("payroll:manage")
  @Post("runs/:id/cancel")
  @HttpCode(HttpStatus.OK)
  async cancelRun(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return { data: await this.payroll.cancelRun(user, id) };
  }

  @RequirePermissions("payroll:read_all")
  @Get("runs/:id/adjustments")
  listAdjustments(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Query() query: PayrollListQueryDto,
  ) {
    return this.payroll.listAdjustments(user, id, query);
  }

  @RequirePermissions("payroll:manage")
  @Post("runs/:id/adjustments")
  async createAdjustment(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: PayrollAdjustmentDto,
  ) {
    return { data: await this.payroll.createAdjustment(user, id, body) };
  }

  @RequirePermissions("payroll:manage")
  @Delete("runs/:id/adjustments/:adjustmentId")
  async deleteAdjustment(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Param("adjustmentId", new ParseUUIDPipe()) adjustmentId: string,
  ) {
    return { data: await this.payroll.deleteAdjustment(user, id, adjustmentId) };
  }

  @RequirePermissions("payroll:read_self")
  @Get("payslips")
  listPayslips(@CurrentUser() user: AuthUser, @Query() query: PayslipListQueryDto) {
    return this.payroll.listPayslips(user, query);
  }

  @RequirePermissions("payroll:read_self")
  @Get("payslips/:id/pdf")
  @ApiOperation({ summary: "Download an issued payslip as a PDF document" })
  async downloadPayslipPdf(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Res() res: Response,
  ) {
    const file = await this.payroll.payslipPdf(user, id);
    res.setHeader("Content-Type", file.contentType);
    res.setHeader("Content-Length", String(file.body.length));
    res.setHeader("Content-Disposition", `attachment; filename="${file.fileName}"`);
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.send(file.body);
  }

  @RequirePermissions("payroll:read_self")
  @Get("payslips/:id")
  async getPayslip(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return { data: await this.payroll.getPayslip(user, id) };
  }
}
