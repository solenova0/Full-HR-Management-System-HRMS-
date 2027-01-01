import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  Res,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import type { Request, Response } from "express";
import { CSRF_COOKIE_NAME } from "@hrms/config";
import { CurrentUser, Public, RateLimit, type AuthUser } from "../../common/decorators";
import {
  ChangePasswordDto,
  ForgotPasswordDto,
  LoginDto,
  MfaConfirmDto,
  MfaConfirmEnrollmentDto,
  MfaDisableDto,
  MfaEnrollmentTokenDto,
  MfaRegenerateRecoveryCodesDto,
  MfaVerifyDto,
  RegisterCompanyDto,
  ResendVerificationDto,
  ResetPasswordDto,
  SelectTenantDto,
  UpdateProfileDto,
  VerifyEmailDto,
} from "../../common/dto";
import { AuthService, type AuthResult } from "./auth.service";
import { assertCsrf, clearAuthCookies, readRefreshCookie, requireRefreshCookie, setAuthCookies } from "./cookies";
import { MfaService } from "./mfa.service";
import { SessionService } from "./session.service";

@ApiTags("Auth")
@Controller("auth")
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly session: SessionService,
    private readonly config: ConfigService,
    private readonly mfa: MfaService,
  ) {}

  private respondWithSession(res: Response, result: AuthResult, extra: Record<string, unknown> = {}) {
    setAuthCookies(res, this.config, result.refreshToken, result.csrfToken, this.session.refreshTtlMs);
    const { refreshToken: _refreshToken, ...safe } = result;
    return { data: { ...safe, ...extra } };
  }

  @Public()
  @RateLimit(30, 600)
  @Post("register")
  @ApiOperation({ summary: "Register a company and its owner account" })
  async register(@Body() body: RegisterCompanyDto, @Res({ passthrough: true }) res: Response) {
    const result = await this.auth.registerCompany(body);
    return this.respondWithSession(res, result, { verificationToken: result.verificationToken });
  }

  @Public()
  @RateLimit(60, 300)
  @HttpCode(HttpStatus.OK)
  @Post("login")
  @ApiOperation({ summary: "Authenticate with email and password" })
  async login(@Body() body: LoginDto, @Res({ passthrough: true }) res: Response) {
    const result = await this.auth.login(body);
    if ("requiresTenantSelection" in result || "requiresMfa" in result || "requiresMfaEnrollment" in result) {
      return { data: result };
    }
    return this.respondWithSession(res, result);
  }

  @Public()
  @RateLimit(30, 300)
  @HttpCode(HttpStatus.OK)
  @Post("mfa/verify")
  @ApiOperation({ summary: "Verify an MFA challenge and complete sign-in" })
  async verifyMfa(@Body() body: MfaVerifyDto, @Res({ passthrough: true }) res: Response) {
    const result = await this.auth.verifyMfa(body);
    if ("requiresTenantSelection" in result || "requiresMfaEnrollment" in result) return { data: result };
    return this.respondWithSession(res, result);
  }

  @Public()
  @RateLimit(30, 300)
  @HttpCode(HttpStatus.OK)
  @Post("mfa/enrollment/begin")
  @ApiOperation({ summary: "Begin required MFA enrollment for a tenant policy challenge" })
  async beginRequiredMfaEnrollment(@Body() body: MfaEnrollmentTokenDto) {
    return { data: await this.auth.beginRequiredMfaEnrollment(body) };
  }

  @Public()
  @RateLimit(30, 300)
  @HttpCode(HttpStatus.OK)
  @Post("mfa/enrollment/confirm")
  @ApiOperation({ summary: "Confirm required MFA enrollment and complete sign-in" })
  async confirmRequiredMfaEnrollment(
    @Body() body: MfaConfirmEnrollmentDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.auth.confirmRequiredMfaEnrollment(body);
    return this.respondWithSession(res, result.auth, { recoveryCodes: result.recoveryCodes });
  }

  @Public()
  @RateLimit(60, 300)
  @HttpCode(HttpStatus.OK)
  @Post("select-tenant")
  @ApiOperation({ summary: "Select a tenant after a multi-tenant login" })
  async selectTenant(@Body() body: SelectTenantDto, @Res({ passthrough: true }) res: Response) {
    const result = await this.auth.selectTenant(body);
    if ("requiresMfaEnrollment" in result) return { data: result };
    return this.respondWithSession(res, result);
  }

  @Public()
  @RateLimit(240, 300)
  @HttpCode(HttpStatus.OK)
  @Post("refresh")
  @ApiOperation({ summary: "Rotate the refresh token and issue a new access token" })
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const refreshToken = requireRefreshCookie(req);
    assertCsrf(req);
    const result = await this.auth.refresh(refreshToken);
    const csrfToken = typeof req.cookies?.[CSRF_COOKIE_NAME] === "string" ? (req.cookies[CSRF_COOKIE_NAME] as string) : "";
    setAuthCookies(res, this.config, result.refreshToken, csrfToken, this.session.refreshTtlMs);
    const { refreshToken: _refreshToken, ...safe } = result;
    return { data: { ...safe, csrfToken } };
  }

  @Public()
  @RateLimit(120, 300)
  @HttpCode(HttpStatus.OK)
  @Post("logout")
  @ApiOperation({ summary: "Revoke the current session and clear auth cookies" })
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const refreshToken = readRefreshCookie(req);
    if (refreshToken) {
      assertCsrf(req);
      await this.auth.logout(refreshToken);
    }
    clearAuthCookies(res, this.config);
    return { data: { loggedOut: true } };
  }

  @ApiBearerAuth()
  @Get("me")
  @ApiOperation({ summary: "Get the authenticated user, tenant, roles and permissions" })
  async me(@CurrentUser() user: AuthUser) {
    return { data: await this.auth.me(user) };
  }

  @ApiBearerAuth()
  @Patch("me")
  @ApiOperation({ summary: "Update the authenticated user's profile" })
  async updateMe(@CurrentUser() user: AuthUser, @Body() body: UpdateProfileDto) {
    return { data: await this.auth.updateProfile(user, body) };
  }

  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @Post("change-password")
  @ApiOperation({ summary: "Change password and revoke other sessions" })
  async changePassword(@CurrentUser() user: AuthUser, @Body() body: ChangePasswordDto) {
    return { data: await this.auth.changePassword(user, body) };
  }

  @ApiBearerAuth()
  @Get("sessions")
  @ApiOperation({ summary: "List active sessions for the authenticated user" })
  async sessions(@CurrentUser() user: AuthUser) {
    return { data: await this.auth.listSessions(user) };
  }

  @ApiBearerAuth()
  @Delete("sessions/:id")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Revoke one of the authenticated user's other sessions" })
  async revokeSession(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return { data: await this.auth.revokeSession(user, id) };
  }

  @ApiBearerAuth()
  @Delete("sessions")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Revoke all other active sessions for the authenticated user" })
  async revokeOtherSessions(@CurrentUser() user: AuthUser) {
    return { data: await this.auth.revokeOtherSessions(user) };
  }

  @ApiBearerAuth()
  @Get("mfa/status")
  @ApiOperation({ summary: "Get the authenticated user's MFA status" })
  async mfaStatus(@CurrentUser() user: AuthUser) {
    return { data: await this.mfa.status(user) };
  }

  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @Post("mfa/enroll")
  @ApiOperation({ summary: "Start MFA enrollment and return an authenticator secret" })
  async mfaEnroll(@CurrentUser() user: AuthUser) {
    return { data: await this.mfa.enroll(user) };
  }

  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @Post("mfa/confirm")
  @ApiOperation({ summary: "Confirm MFA enrollment and issue recovery codes" })
  async mfaConfirm(@CurrentUser() user: AuthUser, @Body() body: MfaConfirmDto) {
    return { data: await this.mfa.confirm(user, body) };
  }

  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @Post("mfa/disable")
  @ApiOperation({ summary: "Disable MFA after re-authentication" })
  async mfaDisable(@CurrentUser() user: AuthUser, @Body() body: MfaDisableDto) {
    return { data: await this.mfa.disable(user, body) };
  }

  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @Post("mfa/recovery-codes/regenerate")
  @ApiOperation({ summary: "Regenerate MFA recovery codes after re-authentication" })
  async mfaRegenerateRecoveryCodes(@CurrentUser() user: AuthUser, @Body() body: MfaRegenerateRecoveryCodesDto) {
    return { data: await this.mfa.regenerateRecoveryCodes(user, body) };
  }

  @Public()
  @RateLimit(60, 600)
  @HttpCode(HttpStatus.OK)
  @Post("verify-email")
  @ApiOperation({ summary: "Verify an email address using a verification token" })
  async verifyEmail(@Body() body: VerifyEmailDto) {
    return { data: await this.auth.verifyEmail(body) };
  }

  @Public()
  @RateLimit(20, 600)
  @HttpCode(HttpStatus.OK)
  @Post("resend-verification")
  @ApiOperation({ summary: "Resend an email verification link" })
  async resendVerification(@Body() body: ResendVerificationDto) {
    return { data: await this.auth.resendVerification(body) };
  }

  @Public()
  @RateLimit(20, 600)
  @HttpCode(HttpStatus.OK)
  @Post("forgot-password")
  @ApiOperation({ summary: "Request a password reset link" })
  async forgotPassword(@Body() body: ForgotPasswordDto) {
    return { data: await this.auth.forgotPassword(body) };
  }

  @Public()
  @RateLimit(30, 600)
  @HttpCode(HttpStatus.OK)
  @Post("reset-password")
  @ApiOperation({ summary: "Reset password using a valid reset token" })
  async resetPassword(@Body() body: ResetPasswordDto) {
    return { data: await this.auth.resetPassword(body) };
  }
}
