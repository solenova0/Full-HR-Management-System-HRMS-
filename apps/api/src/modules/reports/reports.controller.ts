import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, Res } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import type { Response } from "express";
import { CurrentUser, RequirePermissions, type AuthUser } from "../../common/decorators";
import { PaginationQueryDto, ReportQueryDto } from "../../common/dto";
import { ReportsService } from "./reports.service";

@ApiTags("Reports")
@ApiBearerAuth()
@Controller("reports")
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @RequirePermissions("report:read")
  @Get("dashboard")
  async dashboard(@CurrentUser() user: AuthUser) {
    return { data: await this.reports.dashboard(user) };
  }

  @RequirePermissions("report:read")
  @Get("run")
  @ApiOperation({ summary: "Run an operational report, optionally formatted as CSV, XLSX or PDF" })
  async run(
    @CurrentUser() user: AuthUser,
    @Query() query: ReportQueryDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    if (query.format !== "json") {
      const file = await this.reports.artifact(user, query);
      res.setHeader("Content-Type", file.contentType);
      res.setHeader("Content-Length", String(file.body.length));
      res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(file.fileName)}`);
      res.setHeader("Cache-Control", "private, no-store");
      res.setHeader("X-Content-Type-Options", "nosniff");
      return file.body;
    }
    return { data: await this.reports.run(user, query) };
  }

  @RequirePermissions("report:export")
  @Post("exports")
  @ApiOperation({ summary: "Generate a stored report export artifact" })
  async createExport(@CurrentUser() user: AuthUser, @Body() body: ReportQueryDto) {
    return { data: await this.reports.createExport(user, body) };
  }

  @RequirePermissions("report:read")
  @Get("exports")
  listExports(@CurrentUser() user: AuthUser, @Query() query: PaginationQueryDto) {
    return this.reports.listExports(user, query);
  }

  @RequirePermissions("report:read")
  @Get("exports/:id")
  async getExport(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return { data: await this.reports.getExport(user, id) };
  }

  @RequirePermissions("report:export")
  @Get("exports/:id/download")
  @ApiOperation({ summary: "Download a completed report export" })
  async downloadExport(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Res() res: Response,
  ) {
    const file = await this.reports.downloadExport(user, id);
    res.setHeader("Content-Type", file.contentType);
    res.setHeader("Content-Length", String(file.body.length));
    res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(file.fileName)}`);
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.send(file.body);
  }
}
