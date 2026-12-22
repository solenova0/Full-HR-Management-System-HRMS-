import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Res } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import type { Response } from "express";
import { CurrentUser, Public, RateLimit, RequirePermissions, type AuthUser } from "../../common/decorators";
import {
  AcceptInvitationDto,
  CreateRoleDto,
  InviteMemberDto,
  UpdateMemberDto,
  UpdateRoleDto,
} from "../../common/dto";
import { AccessService } from "./access.service";
import { AuthService, type AuthResult } from "../auth/auth.service";
import { setAuthCookies } from "../auth/cookies";
import { SessionService } from "../auth/session.service";

@ApiTags("Access Control")
@Controller()
export class AccessController {
  constructor(
    private readonly access: AccessService,
    private readonly auth: AuthService,
    private readonly session: SessionService,
    private readonly config: ConfigService,
  ) {}

  @Public()
  @RateLimit(30, 600)
  @HttpCode(HttpStatus.OK)
  @Post("invitations/accept")
  @ApiOperation({ summary: "Accept a member invitation and sign in" })
  async acceptInvitation(@Body() body: AcceptInvitationDto, @Res({ passthrough: true }) res: Response) {
    const result: AuthResult = await this.auth.acceptInvitation(body);
    setAuthCookies(res, this.config, result.refreshToken, result.csrfToken, this.session.refreshTtlMs);
    const { refreshToken: _refreshToken, ...safe } = result;
    return { data: safe };
  }

  @ApiBearerAuth()
  @RequirePermissions("invitation:manage")
  @Post("invitations")
  @ApiOperation({ summary: "Invite a member to the company" })
  async invite(@CurrentUser() user: AuthUser, @Body() body: InviteMemberDto) {
    return { data: await this.access.inviteMember(user, body) };
  }

  @ApiBearerAuth()
  @RequirePermissions("invitation:manage")
  @Get("invitations")
  @ApiOperation({ summary: "List invitations" })
  async listInvitations(@CurrentUser() user: AuthUser) {
    return { data: await this.access.listInvitations(user) };
  }

  @ApiBearerAuth()
  @RequirePermissions("invitation:manage")
  @Delete("invitations/:id")
  @ApiOperation({ summary: "Revoke a pending invitation" })
  async revokeInvitation(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe({ version: "4" })) id: string) {
    return { data: await this.access.revokeInvitation(user, id) };
  }

  @ApiBearerAuth()
  @RequirePermissions("user:manage")
  @Get("members")
  @ApiOperation({ summary: "List company members" })
  async listMembers(@CurrentUser() user: AuthUser) {
    return { data: await this.access.listMembers(user) };
  }

  @ApiBearerAuth()
  @RequirePermissions("user:manage")
  @Patch("members/:id")
  @ApiOperation({ summary: "Update a member's roles or status" })
  async updateMember(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe({ version: "4" })) id: string,
    @Body() body: UpdateMemberDto,
  ) {
    return { data: await this.access.updateMember(user, id, body) };
  }

  @ApiBearerAuth()
  @Get("roles")
  @ApiOperation({ summary: "List roles" })
  async listRoles(@CurrentUser() user: AuthUser) {
    return { data: await this.access.listRoles(user) };
  }

  @ApiBearerAuth()
  @RequirePermissions("role:manage")
  @Post("roles")
  @ApiOperation({ summary: "Create a custom role" })
  async createRole(@CurrentUser() user: AuthUser, @Body() body: CreateRoleDto) {
    return { data: await this.access.createRole(user, body) };
  }

  @ApiBearerAuth()
  @RequirePermissions("role:manage")
  @Patch("roles/:id")
  @ApiOperation({ summary: "Update a custom role" })
  async updateRole(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe({ version: "4" })) id: string,
    @Body() body: UpdateRoleDto,
  ) {
    return { data: await this.access.updateRole(user, id, body) };
  }

  @ApiBearerAuth()
  @RequirePermissions("role:manage")
  @Delete("roles/:id")
  @ApiOperation({ summary: "Delete an unused custom role" })
  async deleteRole(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe({ version: "4" })) id: string) {
    return { data: await this.access.deleteRole(user, id) };
  }

  @ApiBearerAuth()
  @Get("permissions")
  @ApiOperation({ summary: "List available permissions" })
  async listPermissions() {
    return { data: await this.access.listPermissions() };
  }
}
