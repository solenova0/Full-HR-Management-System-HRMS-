import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { CurrentUser, RequirePermissions, type AuthUser } from "../../common/decorators";
import {
  CreateApplicationDto,
  CreateCandidateDto,
  CreateInterviewDto,
  CreateOfferDto,
  CreateRequisitionDto,
  HireOfferDto,
  InterviewFeedbackDto,
  OfferDecisionDto,
  TalentListQueryDto,
  UpdateApplicationStageDto,
  UpdateCandidateDto,
  UpdateRequisitionDto,
} from "../../common/dto";
import { RecruitmentService } from "./recruitment.service";

@ApiTags("Recruitment")
@ApiBearerAuth()
@Controller("recruitment")
export class RecruitmentController {
  constructor(private readonly recruitment: RecruitmentService) {}

  @RequirePermissions("recruitment:read")
  @Get("requisitions")
  listRequisitions(@CurrentUser() user: AuthUser, @Query() query: TalentListQueryDto) {
    return this.recruitment.listRequisitions(user, query);
  }

  @RequirePermissions("recruitment:manage")
  @Post("requisitions")
  async createRequisition(@CurrentUser() user: AuthUser, @Body() body: CreateRequisitionDto) {
    return { data: await this.recruitment.createRequisition(user, body) };
  }

  @RequirePermissions("recruitment:read")
  @Get("requisitions/:id")
  async getRequisition(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return { data: await this.recruitment.getRequisition(user, id) };
  }

  @RequirePermissions("recruitment:manage")
  @Patch("requisitions/:id")
  async updateRequisition(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: UpdateRequisitionDto,
  ) {
    return { data: await this.recruitment.updateRequisition(user, id, body) };
  }

  @RequirePermissions("recruitment:manage")
  @Delete("requisitions/:id")
  async deleteRequisition(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return { data: await this.recruitment.deleteRequisition(user, id) };
  }

  @RequirePermissions("recruitment:read")
  @Get("candidates")
  listCandidates(@CurrentUser() user: AuthUser, @Query() query: TalentListQueryDto) {
    return this.recruitment.listCandidates(user, query);
  }

  @RequirePermissions("recruitment:manage")
  @Post("candidates")
  async createCandidate(@CurrentUser() user: AuthUser, @Body() body: CreateCandidateDto) {
    return { data: await this.recruitment.createCandidate(user, body) };
  }

  @RequirePermissions("recruitment:read")
  @Get("candidates/:id")
  async getCandidate(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return { data: await this.recruitment.getCandidate(user, id) };
  }

  @RequirePermissions("recruitment:manage")
  @Patch("candidates/:id")
  async updateCandidate(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: UpdateCandidateDto,
  ) {
    return { data: await this.recruitment.updateCandidate(user, id, body) };
  }

  @RequirePermissions("recruitment:manage")
  @Delete("candidates/:id")
  async deleteCandidate(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return { data: await this.recruitment.deleteCandidate(user, id) };
  }

  @RequirePermissions("recruitment:read")
  @Get("applications")
  listApplications(@CurrentUser() user: AuthUser, @Query() query: TalentListQueryDto) {
    return this.recruitment.listApplications(user, query);
  }

  @RequirePermissions("recruitment:manage")
  @Post("applications")
  async createApplication(@CurrentUser() user: AuthUser, @Body() body: CreateApplicationDto) {
    return { data: await this.recruitment.createApplication(user, body) };
  }

  @RequirePermissions("recruitment:read")
  @Get("applications/:id")
  async getApplication(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return { data: await this.recruitment.getApplication(user, id) };
  }

  @RequirePermissions("recruitment:manage")
  @Patch("applications/:id/stage")
  async updateApplicationStage(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: UpdateApplicationStageDto,
  ) {
    return { data: await this.recruitment.updateApplicationStage(user, id, body) };
  }

  @RequirePermissions("recruitment:read")
  @Get("interviews")
  listInterviews(@CurrentUser() user: AuthUser, @Query() query: TalentListQueryDto) {
    return this.recruitment.listInterviews(user, query);
  }

  @RequirePermissions("recruitment:manage")
  @Post("interviews")
  async createInterview(@CurrentUser() user: AuthUser, @Body() body: CreateInterviewDto) {
    return { data: await this.recruitment.createInterview(user, body) };
  }

  @RequirePermissions("recruitment:manage")
  @Post("interviews/:id/feedback")
  @HttpCode(HttpStatus.OK)
  async submitInterviewFeedback(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: InterviewFeedbackDto,
  ) {
    return { data: await this.recruitment.submitInterviewFeedback(user, id, body) };
  }

  @RequirePermissions("recruitment:read")
  @Get("offers")
  listOffers(@CurrentUser() user: AuthUser, @Query() query: TalentListQueryDto) {
    return this.recruitment.listOffers(user, query);
  }

  @RequirePermissions("recruitment:manage")
  @Post("offers")
  async createOffer(@CurrentUser() user: AuthUser, @Body() body: CreateOfferDto) {
    return { data: await this.recruitment.createOffer(user, body) };
  }

  @RequirePermissions("recruitment:read")
  @Get("offers/:id")
  async getOffer(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return { data: await this.recruitment.getOffer(user, id) };
  }

  @RequirePermissions("recruitment:manage")
  @Post("offers/:id/send")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Send a draft offer" })
  async sendOffer(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return { data: await this.recruitment.sendOffer(user, id) };
  }

  @RequirePermissions("recruitment:manage")
  @Post("offers/:id/decision")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Record a candidate offer decision" })
  async decideOffer(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: OfferDecisionDto,
  ) {
    return { data: await this.recruitment.decideOffer(user, id, body) };
  }

  @RequirePermissions("recruitment:hire")
  @Post("offers/:id/hire")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Hire an accepted candidate and create employee record" })
  async hireOffer(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: HireOfferDto,
  ) {
    return { data: await this.recruitment.hireOffer(user, id, body) };
  }
}
