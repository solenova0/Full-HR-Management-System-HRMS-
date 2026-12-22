import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { CurrentUser, RequirePermissions, type AuthUser } from "../../common/decorators";
import {
  CompleteTrainingDto,
  CreateTrainingCourseDto,
  CreateTrainingSessionDto,
  EnrollTrainingDto,
  TalentListQueryDto,
  UpdateTrainingCourseDto,
  UpdateTrainingSessionDto,
} from "../../common/dto";
import { TrainingService } from "./training.service";

@ApiTags("Training")
@ApiBearerAuth()
@Controller("training")
export class TrainingController {
  constructor(private readonly training: TrainingService) {}

  @RequirePermissions("training:read")
  @Get("courses")
  listCourses(@CurrentUser() user: AuthUser, @Query() query: TalentListQueryDto) {
    return this.training.listCourses(user, query);
  }

  @RequirePermissions("training:manage")
  @Post("courses")
  async createCourse(@CurrentUser() user: AuthUser, @Body() body: CreateTrainingCourseDto) {
    return { data: await this.training.createCourse(user, body) };
  }

  @RequirePermissions("training:read")
  @Get("courses/:id")
  async getCourse(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return { data: await this.training.getCourse(user, id) };
  }

  @RequirePermissions("training:manage")
  @Patch("courses/:id")
  async updateCourse(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: UpdateTrainingCourseDto,
  ) {
    return { data: await this.training.updateCourse(user, id, body) };
  }

  @RequirePermissions("training:manage")
  @Delete("courses/:id")
  async deleteCourse(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return { data: await this.training.deleteCourse(user, id) };
  }

  @RequirePermissions("training:read")
  @Get("sessions")
  listSessions(@CurrentUser() user: AuthUser, @Query() query: TalentListQueryDto) {
    return this.training.listSessions(user, query);
  }

  @RequirePermissions("training:manage")
  @Post("sessions")
  async createSession(@CurrentUser() user: AuthUser, @Body() body: CreateTrainingSessionDto) {
    return { data: await this.training.createSession(user, body) };
  }

  @RequirePermissions("training:read")
  @Get("sessions/:id")
  async getSession(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return { data: await this.training.getSession(user, id) };
  }

  @RequirePermissions("training:manage")
  @Patch("sessions/:id")
  async updateSession(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: UpdateTrainingSessionDto,
  ) {
    return { data: await this.training.updateSession(user, id, body) };
  }

  @RequirePermissions("training:manage")
  @Delete("sessions/:id")
  async deleteSession(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return { data: await this.training.deleteSession(user, id) };
  }

  @RequirePermissions("training:read")
  @Get("enrollments")
  listEnrollments(@CurrentUser() user: AuthUser, @Query() query: TalentListQueryDto) {
    return this.training.listEnrollments(user, query);
  }

  @RequirePermissions("training:read")
  @Post("enrollments")
  @ApiOperation({ summary: "Enroll yourself (or any employee with training:manage) in a session" })
  async enroll(@CurrentUser() user: AuthUser, @Body() body: EnrollTrainingDto) {
    return { data: await this.training.enroll(user, body) };
  }

  @RequirePermissions("training:read")
  @Get("enrollments/:id")
  async getEnrollment(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return { data: await this.training.getEnrollment(user, id) };
  }

  @RequirePermissions("training:read")
  @Post("enrollments/:id/complete")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Complete or mark no-show for a training enrollment; issues a certificate on completion" })
  async completeEnrollment(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: CompleteTrainingDto,
  ) {
    return { data: await this.training.completeEnrollment(user, id, body) };
  }

  @RequirePermissions("training:read")
  @Get("certificates")
  listCertificates(@CurrentUser() user: AuthUser, @Query() query: TalentListQueryDto) {
    return this.training.listCertificates(user, query);
  }

  @RequirePermissions("training:read")
  @Get("certificates/:id")
  async getCertificate(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return { data: await this.training.getCertificate(user, id) };
  }
}
