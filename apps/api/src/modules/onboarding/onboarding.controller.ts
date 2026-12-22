import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { CurrentUser, RequirePermissions, type AuthUser } from "../../common/decorators";
import {
  CreateOnboardingDto,
  OnboardingTaskUpdateDto,
  OnboardingTemplateDto,
  TalentListQueryDto,
  UpdateOnboardingTemplateDto,
} from "../../common/dto";
import { OnboardingService } from "./onboarding.service";

@ApiTags("Onboarding")
@ApiBearerAuth()
@Controller("onboarding")
export class OnboardingController {
  constructor(private readonly onboarding: OnboardingService) {}

  @RequirePermissions("onboarding:read")
  @Get("templates")
  async listTemplates(@CurrentUser() user: AuthUser, @Query() query: TalentListQueryDto) {
    return this.onboarding.listTemplates(user, query);
  }

  @RequirePermissions("onboarding:manage")
  @Post("templates")
  async createTemplate(@CurrentUser() user: AuthUser, @Body() body: OnboardingTemplateDto) {
    return { data: await this.onboarding.createTemplate(user, body) };
  }

  @RequirePermissions("onboarding:read")
  @Get("templates/:id")
  async getTemplate(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return { data: await this.onboarding.getTemplate(user, id) };
  }

  @RequirePermissions("onboarding:manage")
  @Patch("templates/:id")
  async updateTemplate(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: UpdateOnboardingTemplateDto,
  ) {
    return { data: await this.onboarding.updateTemplate(user, id, body) };
  }

  @RequirePermissions("onboarding:manage")
  @Delete("templates/:id")
  async deleteTemplate(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return { data: await this.onboarding.deleteTemplate(user, id) };
  }

  @RequirePermissions("onboarding:read")
  @Get("instances")
  listInstances(@CurrentUser() user: AuthUser, @Query() query: TalentListQueryDto) {
    return this.onboarding.listInstances(user, query);
  }

  @RequirePermissions("onboarding:manage")
  @Post("instances")
  async createInstance(@CurrentUser() user: AuthUser, @Body() body: CreateOnboardingDto) {
    return { data: await this.onboarding.createInstance(user, body) };
  }

  @RequirePermissions("onboarding:read")
  @Get("instances/:id")
  async getInstance(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return { data: await this.onboarding.getInstance(user, id) };
  }

  @RequirePermissions("onboarding:read")
  @Patch("instances/:id/tasks/:taskId")
  @ApiOperation({ summary: "Update an onboarding task status" })
  async updateTask(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Param("taskId", new ParseUUIDPipe()) taskId: string,
    @Body() body: OnboardingTaskUpdateDto,
  ) {
    return { data: await this.onboarding.updateTask(user, id, taskId, body) };
  }
}
