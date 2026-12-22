import { Controller, Get, Param, ParseUUIDPipe, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { CurrentUser, RequirePermissions, type AuthUser } from "../../common/decorators";
import { AuditListQueryDto } from "../../common/dto";
import { AuditServiceQuery } from "./audit-query.service";

@ApiTags("Audit")
@ApiBearerAuth()
@Controller("audit-logs")
export class AuditController {
  constructor(private readonly auditQuery: AuditServiceQuery) {}

  @RequirePermissions("audit:read")
  @Get()
  list(@CurrentUser() user: AuthUser, @Query() query: AuditListQueryDto) {
    return this.auditQuery.list(user, query);
  }

  @RequirePermissions("audit:read")
  @Get("verify")
  @ApiOperation({ summary: "Verify the tamper-evident audit hash chain for this workspace" })
  async verify(@CurrentUser() user: AuthUser) {
    return { data: await this.auditQuery.verify(user) };
  }

  @RequirePermissions("audit:read")
  @Get(":id")
  async getOne(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return { data: await this.auditQuery.getOne(user, id) };
  }
}
