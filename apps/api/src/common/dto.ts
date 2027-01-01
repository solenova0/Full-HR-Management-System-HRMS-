import { createZodDto } from "nestjs-zod";
import {
  acceptInvitationSchema,
  attendanceAdjustmentDecisionSchema,
  attendanceAdjustmentSchema,
  attendanceCheckInSchema,
  attendanceCheckOutSchema,
  attendanceListQuerySchema,
  auditListQuerySchema,
  bankAccountSchema,
  changeEmploymentSchema,
  changePasswordSchema,
  completeTrainingSchema,
  createApplicationSchema,
  createCandidateSchema,
  createDepartmentSchema,
  createEmployeeSchema,
  createGoalSchema,
  createHolidaySchema,
  createInterviewSchema,
  createLeavePolicySchema,
  createLeaveRequestSchema,
  createLeaveTypeSchema,
  createLocationSchema,
  createOfferSchema,
  createOffboardingSchema,
  createOnboardingSchema,
  createPayrollPeriodSchema,
  createPayrollRunSchema,
  createPerformanceCycleSchema,
  createPerformanceReviewSchema,
  createPlanSchema,
  createPositionSchema,
  createRequisitionSchema,
  createRoleSchema,
  createSalaryAssignmentSchema,
  createSalaryComponentSchema,
  createSalaryStructureSchema,
  createScheduleSchema,
  createSubscriptionInvoiceSchema,
  createTrainingCourseSchema,
  createTrainingSessionSchema,
  documentListQuerySchema,
  emergencyContactSchema,
  employeeListQuerySchema,
  enrollTrainingSchema,
  finalSettlementAdjustmentSchema,
  forgotPasswordSchema,
  hireOfferSchema,
  interviewFeedbackSchema,
  inviteMemberSchema,
  leaveBalanceQuerySchema,
  leaveDecisionSchema,
  leaveListQuerySchema,
  loginSchema,
  mfaConfirmEnrollmentSchema,
  mfaConfirmSchema,
  mfaDisableSchema,
  mfaEnrollmentTokenSchema,
  mfaRegenerateRecoveryCodesSchema,
  mfaVerifySchema,
  notificationListQuerySchema,
  offboardingTaskUpdateSchema,
  offerDecisionSchema,
  onboardingTaskUpdateSchema,
  onboardingTemplateSchema,
  organizationListQuerySchema,
  paginationQuerySchema,
  payrollAdjustmentSchema,
  payrollListQuerySchema,
  payrollRulesSchema,
  payrollRunDecisionSchema,
  payslipListQuerySchema,
  recordExitInterviewSchema,
  registerCompanySchema,
  reportQuerySchema,
  resendVerificationSchema,
  resetPasswordSchema,
  selectTenantSchema,
  sendNotificationSchema,
  settingsUpdateSchema,
  submitReviewSchema,
  subscriptionInvoiceListQuerySchema,
  talentListQuerySchema,
  terminateEmployeeSchema,
  updateNotificationPreferencesSchema,
  updateTrainingCourseSchema,
  updateTrainingSessionSchema,
  updateApplicationStageSchema,
  updateCandidateSchema,
  updateDepartmentSchema,
  updateDocumentSchema,
  updateEmployeeSchema,
  updateGoalSchema,
  updateHolidaySchema,
  updateLeavePolicySchema,
  updateLeaveTypeSchema,
  updateLocationSchema,
  updateMemberSchema,
  updateOnboardingTemplateSchema,
  updatePerformanceCycleSchema,
  updatePositionSchema,
  updateProfileSchema,
  updateRequisitionSchema,
  updateRoleSchema,
  updateSalaryAssignmentSchema,
  updateSalaryComponentSchema,
  updateSalaryStructureSchema,
  updateScheduleSchema,
  updateSubscriptionSchema,
  verifyEmailSchema,
} from "@hrms/contracts";

export class PaginationQueryDto extends createZodDto(paginationQuerySchema) {}
export class OrganizationListQueryDto extends createZodDto(organizationListQuerySchema) {}
export class EmployeeListQueryDto extends createZodDto(employeeListQuerySchema) {}
export class AttendanceListQueryDto extends createZodDto(attendanceListQuerySchema) {}
export class LeaveListQueryDto extends createZodDto(leaveListQuerySchema) {}
export class LeaveBalanceQueryDto extends createZodDto(leaveBalanceQuerySchema) {}
export class PayrollListQueryDto extends createZodDto(payrollListQuerySchema) {}
export class TalentListQueryDto extends createZodDto(talentListQuerySchema) {}
export class DocumentListQueryDto extends createZodDto(documentListQuerySchema) {}
export class NotificationListQueryDto extends createZodDto(notificationListQuerySchema) {}

export class RegisterCompanyDto extends createZodDto(registerCompanySchema) {}
export class LoginDto extends createZodDto(loginSchema) {}
export class MfaVerifyDto extends createZodDto(mfaVerifySchema) {}
export class MfaConfirmDto extends createZodDto(mfaConfirmSchema) {}
export class MfaEnrollmentTokenDto extends createZodDto(mfaEnrollmentTokenSchema) {}
export class MfaConfirmEnrollmentDto extends createZodDto(mfaConfirmEnrollmentSchema) {}
export class MfaDisableDto extends createZodDto(mfaDisableSchema) {}
export class MfaRegenerateRecoveryCodesDto extends createZodDto(mfaRegenerateRecoveryCodesSchema) {}
export class SelectTenantDto extends createZodDto(selectTenantSchema) {}
export class InviteMemberDto extends createZodDto(inviteMemberSchema) {}
export class AcceptInvitationDto extends createZodDto(acceptInvitationSchema) {}
export class ForgotPasswordDto extends createZodDto(forgotPasswordSchema) {}
export class ResendVerificationDto extends createZodDto(resendVerificationSchema) {}
export class ResetPasswordDto extends createZodDto(resetPasswordSchema) {}
export class VerifyEmailDto extends createZodDto(verifyEmailSchema) {}
export class ChangePasswordDto extends createZodDto(changePasswordSchema) {}
export class UpdateProfileDto extends createZodDto(updateProfileSchema) {}
export class UpdateMemberDto extends createZodDto(updateMemberSchema) {}
export class CreateRoleDto extends createZodDto(createRoleSchema) {}
export class UpdateRoleDto extends createZodDto(updateRoleSchema) {}

export class CreateLocationDto extends createZodDto(createLocationSchema) {}
export class UpdateLocationDto extends createZodDto(updateLocationSchema) {}
export class CreateDepartmentDto extends createZodDto(createDepartmentSchema) {}
export class UpdateDepartmentDto extends createZodDto(updateDepartmentSchema) {}
export class CreatePositionDto extends createZodDto(createPositionSchema) {}
export class UpdatePositionDto extends createZodDto(updatePositionSchema) {}
export class CreateScheduleDto extends createZodDto(createScheduleSchema) {}
export class UpdateScheduleDto extends createZodDto(updateScheduleSchema) {}
export class CreateHolidayDto extends createZodDto(createHolidaySchema) {}
export class UpdateHolidayDto extends createZodDto(updateHolidaySchema) {}

export class CreateEmployeeDto extends createZodDto(createEmployeeSchema) {}
export class UpdateEmployeeDto extends createZodDto(updateEmployeeSchema) {}
export class EmergencyContactDto extends createZodDto(emergencyContactSchema) {}
export class BankAccountDto extends createZodDto(bankAccountSchema) {}
export class TerminateEmployeeDto extends createZodDto(terminateEmployeeSchema) {}
export class ChangeEmploymentDto extends createZodDto(changeEmploymentSchema) {}

export class AttendanceCheckInDto extends createZodDto(attendanceCheckInSchema) {}
export class AttendanceCheckOutDto extends createZodDto(attendanceCheckOutSchema) {}
export class AttendanceAdjustmentDto extends createZodDto(attendanceAdjustmentSchema) {}
export class AttendanceAdjustmentDecisionDto extends createZodDto(attendanceAdjustmentDecisionSchema) {}
export class CreateLeaveTypeDto extends createZodDto(createLeaveTypeSchema) {}
export class UpdateLeaveTypeDto extends createZodDto(updateLeaveTypeSchema) {}
export class CreateLeavePolicyDto extends createZodDto(createLeavePolicySchema) {}
export class UpdateLeavePolicyDto extends createZodDto(updateLeavePolicySchema) {}
export class CreateLeaveRequestDto extends createZodDto(createLeaveRequestSchema) {}
export class LeaveDecisionDto extends createZodDto(leaveDecisionSchema) {}

export class CreateSalaryComponentDto extends createZodDto(createSalaryComponentSchema) {}
export class UpdateSalaryComponentDto extends createZodDto(updateSalaryComponentSchema) {}
export class CreateSalaryStructureDto extends createZodDto(createSalaryStructureSchema) {}
export class UpdateSalaryStructureDto extends createZodDto(updateSalaryStructureSchema) {}
export class CreateSalaryAssignmentDto extends createZodDto(createSalaryAssignmentSchema) {}
export class UpdateSalaryAssignmentDto extends createZodDto(updateSalaryAssignmentSchema) {}
export class CreatePayrollPeriodDto extends createZodDto(createPayrollPeriodSchema) {}
export class CreatePayrollRunDto extends createZodDto(createPayrollRunSchema) {}
export class PayrollRunDecisionDto extends createZodDto(payrollRunDecisionSchema) {}
export class PayrollAdjustmentDto extends createZodDto(payrollAdjustmentSchema) {}
export class FinalSettlementAdjustmentDto extends createZodDto(finalSettlementAdjustmentSchema) {}
export class PayrollRulesDto extends createZodDto(payrollRulesSchema) {}
export class PayslipListQueryDto extends createZodDto(payslipListQuerySchema) {}

export class CreateRequisitionDto extends createZodDto(createRequisitionSchema) {}
export class UpdateRequisitionDto extends createZodDto(updateRequisitionSchema) {}
export class CreateCandidateDto extends createZodDto(createCandidateSchema) {}
export class UpdateCandidateDto extends createZodDto(updateCandidateSchema) {}
export class CreateApplicationDto extends createZodDto(createApplicationSchema) {}
export class UpdateApplicationStageDto extends createZodDto(updateApplicationStageSchema) {}
export class CreateInterviewDto extends createZodDto(createInterviewSchema) {}
export class InterviewFeedbackDto extends createZodDto(interviewFeedbackSchema) {}
export class CreateOfferDto extends createZodDto(createOfferSchema) {}
export class OfferDecisionDto extends createZodDto(offerDecisionSchema) {}
export class HireOfferDto extends createZodDto(hireOfferSchema) {}
export class OnboardingTemplateDto extends createZodDto(onboardingTemplateSchema) {}
export class UpdateOnboardingTemplateDto extends createZodDto(updateOnboardingTemplateSchema) {}
export class CreateOnboardingDto extends createZodDto(createOnboardingSchema) {}
export class OnboardingTaskUpdateDto extends createZodDto(onboardingTaskUpdateSchema) {}
export class CreateOffboardingDto extends createZodDto(createOffboardingSchema) {}
export class OffboardingTaskUpdateDto extends createZodDto(offboardingTaskUpdateSchema) {}
export class RecordExitInterviewDto extends createZodDto(recordExitInterviewSchema) {}
export class CreatePerformanceCycleDto extends createZodDto(createPerformanceCycleSchema) {}
export class UpdatePerformanceCycleDto extends createZodDto(updatePerformanceCycleSchema) {}
export class CreateGoalDto extends createZodDto(createGoalSchema) {}
export class UpdateGoalDto extends createZodDto(updateGoalSchema) {}
export class CreatePerformanceReviewDto extends createZodDto(createPerformanceReviewSchema) {}
export class SubmitReviewDto extends createZodDto(submitReviewSchema) {}
export class CreateTrainingCourseDto extends createZodDto(createTrainingCourseSchema) {}
export class UpdateTrainingCourseDto extends createZodDto(updateTrainingCourseSchema) {}
export class CreateTrainingSessionDto extends createZodDto(createTrainingSessionSchema) {}
export class UpdateTrainingSessionDto extends createZodDto(updateTrainingSessionSchema) {}
export class EnrollTrainingDto extends createZodDto(enrollTrainingSchema) {}
export class CompleteTrainingDto extends createZodDto(completeTrainingSchema) {}

export class UpdateDocumentDto extends createZodDto(updateDocumentSchema) {}
export class UpdateNotificationPreferencesDto extends createZodDto(updateNotificationPreferencesSchema) {}
export class SendNotificationDto extends createZodDto(sendNotificationSchema) {}
export class SettingsUpdateDto extends createZodDto(settingsUpdateSchema) {}
export class ReportQueryDto extends createZodDto(reportQuerySchema) {}
export class CreatePlanDto extends createZodDto(createPlanSchema) {}
export class UpdateSubscriptionDto extends createZodDto(updateSubscriptionSchema) {}
export class CreateSubscriptionInvoiceDto extends createZodDto(createSubscriptionInvoiceSchema) {}
export class SubscriptionInvoiceListQueryDto extends createZodDto(subscriptionInvoiceListQuerySchema) {}
export class AuditListQueryDto extends createZodDto(auditListQuerySchema) {}
