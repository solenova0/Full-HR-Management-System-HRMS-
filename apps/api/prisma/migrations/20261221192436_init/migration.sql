-- CreateEnum
CREATE TYPE "TenantStatus" AS ENUM ('TRIAL', 'ACTIVE', 'SUSPENDED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "UserStatus" AS ENUM ('ACTIVE', 'SUSPENDED', 'DISABLED');

-- CreateEnum
CREATE TYPE "MembershipStatus" AS ENUM ('ACTIVE', 'INVITED', 'SUSPENDED', 'REMOVED');

-- CreateEnum
CREATE TYPE "InvitationStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REVOKED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "TokenType" AS ENUM ('EMAIL_VERIFICATION', 'PASSWORD_RESET');

-- CreateEnum
CREATE TYPE "DataScope" AS ENUM ('SELF', 'TEAM', 'DEPARTMENT', 'LOCATION', 'TENANT');

-- CreateEnum
CREATE TYPE "SubscriptionStatus" AS ENUM ('TRIAL', 'ACTIVE', 'PAST_DUE', 'CANCELLED');

-- CreateEnum
CREATE TYPE "InvoiceStatus" AS ENUM ('DRAFT', 'OPEN', 'PAID', 'VOID', 'PAST_DUE');

-- CreateEnum
CREATE TYPE "OutboxStatus" AS ENUM ('PENDING', 'PROCESSING', 'PROCESSED', 'FAILED');

-- CreateEnum
CREATE TYPE "IdempotencyStatus" AS ENUM ('IN_PROGRESS', 'COMPLETED', 'FAILED');

-- CreateEnum
CREATE TYPE "EmploymentType" AS ENUM ('FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERN', 'TEMPORARY');

-- CreateEnum
CREATE TYPE "EmployeeStatus" AS ENUM ('DRAFT', 'ACTIVE', 'PROBATION', 'ON_LEAVE', 'SUSPENDED', 'TERMINATED');

-- CreateEnum
CREATE TYPE "EmploymentChangeType" AS ENUM ('HIRE', 'PROMOTION', 'TRANSFER', 'SALARY_CHANGE', 'POSITION_CHANGE', 'MANAGER_CHANGE', 'STATUS_CHANGE', 'TERMINATION');

-- CreateEnum
CREATE TYPE "AttendanceSource" AS ENUM ('WEB', 'MOBILE', 'BIOMETRIC', 'IMPORT', 'MANUAL');

-- CreateEnum
CREATE TYPE "AttendanceSessionStatus" AS ENUM ('ACTIVE', 'COMPLETED', 'ADJUSTED', 'VOID');

-- CreateEnum
CREATE TYPE "AttendanceDayStatus" AS ENUM ('PRESENT', 'ABSENT', 'LATE', 'HALF_DAY', 'LEAVE', 'HOLIDAY', 'REST_DAY');

-- CreateEnum
CREATE TYPE "AdjustmentStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "LeaveRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "LeaveDayPortion" AS ENUM ('FULL', 'MORNING', 'AFTERNOON');

-- CreateEnum
CREATE TYPE "ApprovalStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "LeaveLedgerEntryType" AS ENUM ('ACCRUAL', 'CARRY_OVER', 'REQUEST', 'APPROVAL', 'REJECTION', 'CANCELLATION', 'ADJUSTMENT', 'EXPIRY');

-- CreateEnum
CREATE TYPE "AccrualMethod" AS ENUM ('MONTHLY_ACCRUAL', 'ANNUAL_GRANT', 'PER_HOUR_WORKED');

-- CreateEnum
CREATE TYPE "AccrualFrequency" AS ENUM ('MONTHLY', 'ANNUAL', 'PER_PAY_PERIOD');

-- CreateEnum
CREATE TYPE "ComponentType" AS ENUM ('EARNING', 'DEDUCTION', 'EMPLOYER_CONTRIBUTION');

-- CreateEnum
CREATE TYPE "ComponentCalculationType" AS ENUM ('FIXED', 'PERCENTAGE', 'PER_UNIT');

-- CreateEnum
CREATE TYPE "StructureStatus" AS ENUM ('DRAFT', 'ACTIVE', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "AssignmentStatus" AS ENUM ('ACTIVE', 'ENDED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "PayrollPeriodStatus" AS ENUM ('OPEN', 'CLOSED');

-- CreateEnum
CREATE TYPE "PayrollRunStatus" AS ENUM ('DRAFT', 'CALCULATING', 'CALCULATED', 'PENDING_APPROVAL', 'APPROVED', 'FINALIZED', 'CANCELLED', 'FAILED');

-- CreateEnum
CREATE TYPE "PayrollEmployeeStatus" AS ENUM ('PENDING', 'CALCULATED', 'ERROR', 'PAID');

-- CreateEnum
CREATE TYPE "AdjustmentKind" AS ENUM ('ADDITION', 'DEDUCTION');

-- CreateEnum
CREATE TYPE "RecruitmentStatus" AS ENUM ('DRAFT', 'OPEN', 'ON_HOLD', 'CLOSED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ApplicationStage" AS ENUM ('APPLIED', 'SCREENING', 'INTERVIEW', 'OFFER', 'HIRED', 'REJECTED', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "ApplicationStatus" AS ENUM ('ACTIVE', 'HIRED', 'REJECTED', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "InterviewStatus" AS ENUM ('SCHEDULED', 'COMPLETED', 'CANCELLED', 'NO_SHOW');

-- CreateEnum
CREATE TYPE "InterviewMode" AS ENUM ('ONSITE', 'VIDEO', 'PHONE');

-- CreateEnum
CREATE TYPE "InterviewRecommendation" AS ENUM ('STRONG_HIRE', 'HIRE', 'NEUTRAL', 'NO_HIRE');

-- CreateEnum
CREATE TYPE "OfferStatus" AS ENUM ('DRAFT', 'SENT', 'ACCEPTED', 'DECLINED', 'WITHDRAWN', 'EXPIRED');

-- CreateEnum
CREATE TYPE "OnboardingStatus" AS ENUM ('PENDING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "OffboardingStatus" AS ENUM ('PENDING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "TaskStatus" AS ENUM ('PENDING', 'IN_PROGRESS', 'COMPLETED', 'BLOCKED');

-- CreateEnum
CREATE TYPE "PerformanceCycleStatus" AS ENUM ('DRAFT', 'ACTIVE', 'CLOSED');

-- CreateEnum
CREATE TYPE "GoalStatus" AS ENUM ('DRAFT', 'ACTIVE', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ReviewType" AS ENUM ('SELF', 'MANAGER', 'PEER', 'UPWARD');

-- CreateEnum
CREATE TYPE "ReviewStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'FINALIZED');

-- CreateEnum
CREATE TYPE "TrainingCourseStatus" AS ENUM ('DRAFT', 'ACTIVE', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "TrainingSessionStatus" AS ENUM ('SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "EnrollmentStatus" AS ENUM ('ENROLLED', 'COMPLETED', 'NO_SHOW', 'CANCELLED');

-- CreateEnum
CREATE TYPE "DocumentCategory" AS ENUM ('IDENTITY', 'CONTRACT', 'EDUCATION', 'CERTIFICATION', 'PAYROLL', 'POLICY', 'MEDICAL', 'OTHER');

-- CreateEnum
CREATE TYPE "DocumentVisibility" AS ENUM ('PRIVATE', 'MANAGERS', 'HR', 'TENANT');

-- CreateEnum
CREATE TYPE "DocumentStatus" AS ENUM ('ACTIVE', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "DocumentAccessAction" AS ENUM ('VIEW', 'DOWNLOAD', 'UPDATE', 'DELETE');

-- CreateEnum
CREATE TYPE "ExportStatus" AS ENUM ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED');

-- CreateTable
CREATE TABLE "tenants" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "status" "TenantStatus" NOT NULL DEFAULT 'TRIAL',
    "timezone" TEXT NOT NULL DEFAULT 'UTC',
    "currency" CHAR(3) NOT NULL DEFAULT 'USD',
    "locale" TEXT NOT NULL DEFAULT 'en-US',
    "suspendedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "tenants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tenant_settings" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "weekStartDay" INTEGER NOT NULL DEFAULT 1,
    "fiscalYearStartMonth" INTEGER NOT NULL DEFAULT 1,
    "dateFormat" TEXT NOT NULL DEFAULT 'YYYY-MM-DD',
    "features" JSONB NOT NULL DEFAULT '{}',
    "branding" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tenant_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "phone" TEXT,
    "emailVerifiedAt" TIMESTAMP(3),
    "status" "UserStatus" NOT NULL DEFAULT 'ACTIVE',
    "locale" TEXT NOT NULL DEFAULT 'en-US',
    "lastLoginAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "memberships" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "employeeId" UUID,
    "status" "MembershipStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "memberships_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "roles" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT,
    "dataScope" "DataScope" NOT NULL DEFAULT 'SELF',
    "isSystem" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "permissions" (
    "id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "module" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "description" TEXT NOT NULL,

    CONSTRAINT "permissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "role_permissions" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "roleId" UUID NOT NULL,
    "permissionId" UUID NOT NULL,

    CONSTRAINT "role_permissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "membership_roles" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "membershipId" UUID NOT NULL,
    "roleId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "membership_roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invitations" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "roleId" UUID NOT NULL,
    "invitedByUserId" UUID NOT NULL,
    "firstName" TEXT,
    "lastName" TEXT,
    "tokenHash" TEXT NOT NULL,
    "status" "InvitationStatus" NOT NULL DEFAULT 'PENDING',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "acceptedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "invitations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sessions" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "membershipId" UUID NOT NULL,
    "familyId" UUID NOT NULL,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refresh_tokens" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "sessionId" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "refresh_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "verification_tokens" (
    "id" UUID NOT NULL,
    "tenantId" UUID,
    "userId" UUID NOT NULL,
    "type" "TokenType" NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "verification_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "plans" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "description" TEXT,
    "employeeLimit" INTEGER NOT NULL DEFAULT 25,
    "storageLimitMb" INTEGER NOT NULL DEFAULT 1024,
    "priceMonthly" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "features" JSONB NOT NULL DEFAULT '{}',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subscriptions" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "planId" UUID NOT NULL,
    "status" "SubscriptionStatus" NOT NULL DEFAULT 'TRIAL',
    "seats" INTEGER NOT NULL DEFAULT 25,
    "billingCycle" TEXT NOT NULL DEFAULT 'MONTHLY',
    "currentPeriodStart" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "currentPeriodEnd" TIMESTAMP(3) NOT NULL,
    "cancelAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "subscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subscription_invoices" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "subscriptionId" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'USD',
    "status" "InvoiceStatus" NOT NULL DEFAULT 'OPEN',
    "dueDate" DATE NOT NULL,
    "paidAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "subscription_invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "actorUserId" UUID,
    "actorMembershipId" UUID,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT,
    "requestId" TEXT,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "before" JSONB,
    "after" JSONB,
    "metadata" JSONB,
    "previousHash" TEXT,
    "hash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "outbox_events" (
    "id" UUID NOT NULL,
    "tenantId" UUID,
    "aggregateType" TEXT NOT NULL,
    "aggregateId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "status" "OutboxStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "availableAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" TIMESTAMP(3),
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "outbox_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "idempotency_keys" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "status" "IdempotencyStatus" NOT NULL DEFAULT 'IN_PROGRESS',
    "responseStatus" INTEGER,
    "responseBody" JSONB,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "idempotency_keys_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "number_sequences" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "prefix" TEXT,
    "nextValue" INTEGER NOT NULL DEFAULT 1,
    "padding" INTEGER NOT NULL DEFAULT 4,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "number_sequences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "locations" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "addressLine1" TEXT,
    "addressLine2" TEXT,
    "city" TEXT,
    "state" TEXT,
    "postalCode" TEXT,
    "country" TEXT,
    "timezone" TEXT NOT NULL DEFAULT 'UTC',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "locations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "departments" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "parentId" UUID,
    "managerEmployeeId" UUID,
    "description" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "departments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "positions" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "departmentId" UUID,
    "grade" TEXT,
    "description" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "positions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "work_schedules" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "timezone" TEXT NOT NULL DEFAULT 'UTC',
    "weeklyHours" DECIMAL(5,2) NOT NULL DEFAULT 40,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "work_schedules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "work_schedule_days" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "scheduleId" UUID NOT NULL,
    "dayOfWeek" INTEGER NOT NULL,
    "isWorkingDay" BOOLEAN NOT NULL DEFAULT true,
    "startTime" TEXT NOT NULL DEFAULT '09:00',
    "endTime" TEXT NOT NULL DEFAULT '17:00',
    "breakMinutes" INTEGER NOT NULL DEFAULT 60,

    CONSTRAINT "work_schedule_days_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "holidays" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "locationId" UUID,
    "recurring" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "holidays_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "employees" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "employeeNumber" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "email" TEXT,
    "personalEmail" TEXT,
    "phone" TEXT,
    "dateOfBirth" DATE,
    "gender" TEXT,
    "nationalId" TEXT,
    "addressLine1" TEXT,
    "addressLine2" TEXT,
    "city" TEXT,
    "state" TEXT,
    "postalCode" TEXT,
    "country" TEXT,
    "departmentId" UUID,
    "positionId" UUID,
    "locationId" UUID,
    "managerEmployeeId" UUID,
    "workScheduleId" UUID,
    "employmentType" "EmploymentType" NOT NULL DEFAULT 'FULL_TIME',
    "hireDate" DATE NOT NULL,
    "probationEndDate" DATE,
    "terminationDate" DATE,
    "terminationType" TEXT,
    "terminationReason" TEXT,
    "status" "EmployeeStatus" NOT NULL DEFAULT 'ACTIVE',
    "userId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "employees_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "employment_history" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "changeType" "EmploymentChangeType" NOT NULL,
    "effectiveDate" DATE NOT NULL,
    "before" JSONB,
    "after" JSONB,
    "note" TEXT,
    "createdByUserId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "employment_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "emergency_contacts" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "relationship" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "email" TEXT,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "emergency_contacts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bank_accounts" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "bankName" TEXT NOT NULL,
    "accountName" TEXT NOT NULL,
    "accountNumberEncrypted" TEXT NOT NULL,
    "accountNumberLast4" TEXT NOT NULL,
    "routingNumberEncrypted" TEXT,
    "ibanEncrypted" TEXT,
    "currency" CHAR(3) NOT NULL DEFAULT 'USD',
    "isPrimary" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "bank_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attendance_sessions" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "scheduleId" UUID,
    "checkInAt" TIMESTAMP(3) NOT NULL,
    "checkOutAt" TIMESTAMP(3),
    "status" "AttendanceSessionStatus" NOT NULL DEFAULT 'ACTIVE',
    "source" "AttendanceSource" NOT NULL DEFAULT 'WEB',
    "workedMinutes" INTEGER,
    "overtimeMinutes" INTEGER NOT NULL DEFAULT 0,
    "notes" TEXT,
    "createdByUserId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "attendance_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attendance_adjustments" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "date" DATE NOT NULL,
    "requestedCheckInAt" TIMESTAMP(3) NOT NULL,
    "requestedCheckOutAt" TIMESTAMP(3) NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "AdjustmentStatus" NOT NULL DEFAULT 'PENDING',
    "reviewedByUserId" UUID,
    "reviewedAt" TIMESTAMP(3),
    "reviewNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "attendance_adjustments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attendance_daily_summaries" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "date" DATE NOT NULL,
    "scheduledMinutes" INTEGER NOT NULL DEFAULT 0,
    "workedMinutes" INTEGER NOT NULL DEFAULT 0,
    "overtimeMinutes" INTEGER NOT NULL DEFAULT 0,
    "status" "AttendanceDayStatus" NOT NULL DEFAULT 'PRESENT',
    "leaveTypeId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "attendance_daily_summaries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "leave_types" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "color" TEXT NOT NULL DEFAULT '#2563eb',
    "requiresApproval" BOOLEAN NOT NULL DEFAULT true,
    "allowHalfDay" BOOLEAN NOT NULL DEFAULT true,
    "requiresDocumentAfterDays" INTEGER NOT NULL DEFAULT 0,
    "description" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "leave_types_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "leave_policies" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "leaveTypeId" UUID NOT NULL,
    "locationId" UUID,
    "employmentType" "EmploymentType",
    "accrualMethod" "AccrualMethod" NOT NULL DEFAULT 'MONTHLY_ACCRUAL',
    "accrualFrequency" "AccrualFrequency" NOT NULL DEFAULT 'MONTHLY',
    "accrualRateDays" DECIMAL(6,2) NOT NULL DEFAULT 1.75,
    "entitlementDays" DECIMAL(6,2) NOT NULL DEFAULT 21,
    "maxCarryOverDays" DECIMAL(6,2) NOT NULL DEFAULT 5,
    "carryOverExpiryMonths" INTEGER NOT NULL DEFAULT 3,
    "probationEligible" BOOLEAN NOT NULL DEFAULT false,
    "negativeBalanceAllowed" BOOLEAN NOT NULL DEFAULT false,
    "effectiveFrom" DATE NOT NULL,
    "effectiveTo" DATE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "leave_policies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "leave_balances" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "leaveTypeId" UUID NOT NULL,
    "year" INTEGER NOT NULL,
    "entitledDays" DECIMAL(7,2) NOT NULL DEFAULT 0,
    "accruedDays" DECIMAL(7,2) NOT NULL DEFAULT 0,
    "carryOverDays" DECIMAL(7,2) NOT NULL DEFAULT 0,
    "usedDays" DECIMAL(7,2) NOT NULL DEFAULT 0,
    "pendingDays" DECIMAL(7,2) NOT NULL DEFAULT 0,
    "adjustmentDays" DECIMAL(7,2) NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "leave_balances_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "leave_requests" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "leaveTypeId" UUID NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "startHalfDay" BOOLEAN NOT NULL DEFAULT false,
    "endHalfDay" BOOLEAN NOT NULL DEFAULT false,
    "totalDays" DECIMAL(6,2) NOT NULL,
    "reason" TEXT NOT NULL,
    "handoverNote" TEXT,
    "status" "LeaveRequestStatus" NOT NULL DEFAULT 'PENDING',
    "currentApproverEmployeeId" UUID,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decidedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "leave_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "leave_request_days" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "leaveRequestId" UUID NOT NULL,
    "date" DATE NOT NULL,
    "portion" "LeaveDayPortion" NOT NULL DEFAULT 'FULL',
    "days" DECIMAL(4,2) NOT NULL,

    CONSTRAINT "leave_request_days_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "leave_approvals" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "leaveRequestId" UUID NOT NULL,
    "approverEmployeeId" UUID,
    "approverUserId" UUID,
    "decision" "ApprovalStatus" NOT NULL DEFAULT 'PENDING',
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "leave_approvals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "leave_ledger" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "leaveTypeId" UUID NOT NULL,
    "date" DATE NOT NULL,
    "deltaDays" DECIMAL(7,2) NOT NULL,
    "entryType" "LeaveLedgerEntryType" NOT NULL,
    "referenceType" TEXT,
    "referenceId" UUID,
    "note" TEXT,
    "createdByUserId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "leave_ledger_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "salary_components" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "type" "ComponentType" NOT NULL,
    "calculationType" "ComponentCalculationType" NOT NULL DEFAULT 'FIXED',
    "defaultAmount" DECIMAL(16,4) NOT NULL DEFAULT 0,
    "defaultPercentage" DECIMAL(8,4) NOT NULL DEFAULT 0,
    "taxable" BOOLEAN NOT NULL DEFAULT true,
    "pensionable" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "description" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "salary_components_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "salary_structures" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "description" TEXT,
    "status" "StructureStatus" NOT NULL DEFAULT 'DRAFT',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "salary_structures_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "salary_structure_components" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "structureId" UUID NOT NULL,
    "componentId" UUID NOT NULL,
    "amountOverride" DECIMAL(16,4),
    "percentageOverride" DECIMAL(8,4),
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "salary_structure_components_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "employee_salary_assignments" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "structureId" UUID NOT NULL,
    "baseSalary" DECIMAL(16,4) NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'USD',
    "effectiveFrom" DATE NOT NULL,
    "effectiveTo" DATE,
    "status" "AssignmentStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdByUserId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "employee_salary_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_periods" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "year" INTEGER NOT NULL,
    "month" INTEGER NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "payDate" DATE NOT NULL,
    "status" "PayrollPeriodStatus" NOT NULL DEFAULT 'OPEN',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "payroll_periods_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_runs" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "periodId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "status" "PayrollRunStatus" NOT NULL DEFAULT 'DRAFT',
    "preparedByUserId" UUID NOT NULL,
    "calculatedAt" TIMESTAMP(3),
    "approvedByUserId" UUID,
    "approvedAt" TIMESTAMP(3),
    "finalizedByUserId" UUID,
    "finalizedAt" TIMESTAMP(3),
    "totalGross" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "totalDeductions" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "totalNet" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "totalEmployerCost" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "currency" CHAR(3) NOT NULL DEFAULT 'USD',
    "ruleSnapshot" JSONB,
    "failureReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "payroll_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_run_employees" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "payrollRunId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "baseSalary" DECIMAL(16,4) NOT NULL,
    "grossPay" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "totalDeductions" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "netPay" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "employerCost" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "currency" CHAR(3) NOT NULL DEFAULT 'USD',
    "status" "PayrollEmployeeStatus" NOT NULL DEFAULT 'PENDING',
    "breakdown" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "payroll_run_employees_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_run_lines" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "payrollRunId" UUID NOT NULL,
    "runEmployeeId" UUID NOT NULL,
    "componentId" UUID,
    "description" TEXT NOT NULL,
    "type" "ComponentType" NOT NULL,
    "calculationType" "ComponentCalculationType",
    "quantity" DECIMAL(16,4),
    "rate" DECIMAL(16,4),
    "amount" DECIMAL(16,2) NOT NULL,
    "taxable" BOOLEAN NOT NULL DEFAULT true,
    "employerContribution" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payroll_run_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_adjustments" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "payrollRunId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "componentId" UUID,
    "description" TEXT NOT NULL,
    "amount" DECIMAL(16,2) NOT NULL,
    "kind" "AdjustmentKind" NOT NULL,
    "reason" TEXT NOT NULL,
    "createdByUserId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payroll_adjustments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payslips" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "payrollRunId" UUID NOT NULL,
    "runEmployeeId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "payslipNumber" TEXT NOT NULL,
    "periodStart" DATE NOT NULL,
    "periodEnd" DATE NOT NULL,
    "payDate" DATE NOT NULL,
    "grossPay" DECIMAL(16,2) NOT NULL,
    "totalDeductions" DECIMAL(16,2) NOT NULL,
    "netPay" DECIMAL(16,2) NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'USD',
    "snapshot" JSONB NOT NULL,
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payslips_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "job_requisitions" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "departmentId" UUID,
    "positionId" UUID,
    "locationId" UUID,
    "hiringManagerEmployeeId" UUID,
    "employmentType" "EmploymentType" NOT NULL DEFAULT 'FULL_TIME',
    "openings" INTEGER NOT NULL DEFAULT 1,
    "description" TEXT NOT NULL,
    "requirements" TEXT,
    "salaryMin" DECIMAL(16,2),
    "salaryMax" DECIMAL(16,2),
    "currency" CHAR(3) NOT NULL DEFAULT 'USD',
    "status" "RecruitmentStatus" NOT NULL DEFAULT 'OPEN',
    "closesAt" DATE,
    "createdByUserId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "job_requisitions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "candidates" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT,
    "source" TEXT,
    "resumeUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "candidates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "applications" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "candidateId" UUID NOT NULL,
    "requisitionId" UUID NOT NULL,
    "stage" "ApplicationStage" NOT NULL DEFAULT 'APPLIED',
    "status" "ApplicationStatus" NOT NULL DEFAULT 'ACTIVE',
    "notes" TEXT,
    "appliedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "applications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "interviews" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "applicationId" UUID NOT NULL,
    "interviewerEmployeeId" UUID NOT NULL,
    "scheduledAt" TIMESTAMP(3) NOT NULL,
    "durationMinutes" INTEGER NOT NULL DEFAULT 60,
    "mode" "InterviewMode" NOT NULL DEFAULT 'VIDEO',
    "notes" TEXT,
    "status" "InterviewStatus" NOT NULL DEFAULT 'SCHEDULED',
    "score" INTEGER,
    "recommendation" "InterviewRecommendation",
    "feedback" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "interviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "offers" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "applicationId" UUID NOT NULL,
    "positionId" UUID,
    "departmentId" UUID,
    "baseSalary" DECIMAL(16,4) NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'USD',
    "startDate" DATE NOT NULL,
    "expiresAt" DATE NOT NULL,
    "status" "OfferStatus" NOT NULL DEFAULT 'DRAFT',
    "notes" TEXT,
    "createdByUserId" UUID,
    "decidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "offers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "onboarding_templates" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "departmentId" UUID,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "onboarding_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "onboarding_template_tasks" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "templateId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "category" TEXT NOT NULL DEFAULT 'HR',
    "dueOffsetDays" INTEGER NOT NULL DEFAULT 0,
    "assigneeRole" TEXT NOT NULL DEFAULT 'HR',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "onboarding_template_tasks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "onboarding_instances" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "templateId" UUID,
    "startDate" DATE NOT NULL,
    "status" "OnboardingStatus" NOT NULL DEFAULT 'PENDING',
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "onboarding_instances_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "onboarding_tasks" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "onboardingId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "category" TEXT NOT NULL DEFAULT 'HR',
    "dueDate" DATE,
    "assigneeRole" TEXT NOT NULL DEFAULT 'HR',
    "status" "TaskStatus" NOT NULL DEFAULT 'PENDING',
    "completedAt" TIMESTAMP(3),
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "onboarding_tasks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "offboarding_instances" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "lastWorkingDate" DATE NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "OffboardingStatus" NOT NULL DEFAULT 'PENDING',
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "offboarding_instances_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "offboarding_tasks" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "offboardingId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'HR',
    "assigneeRole" TEXT NOT NULL DEFAULT 'HR',
    "status" "TaskStatus" NOT NULL DEFAULT 'PENDING',
    "completedAt" TIMESTAMP(3),
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "offboarding_tasks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "performance_cycles" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "status" "PerformanceCycleStatus" NOT NULL DEFAULT 'DRAFT',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "performance_cycles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "goals" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "cycleId" UUID,
    "employeeId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "target" TEXT NOT NULL,
    "weight" INTEGER NOT NULL DEFAULT 100,
    "dueDate" DATE,
    "progress" INTEGER NOT NULL DEFAULT 0,
    "status" "GoalStatus" NOT NULL DEFAULT 'DRAFT',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "goals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "performance_reviews" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "cycleId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "reviewerEmployeeId" UUID NOT NULL,
    "type" "ReviewType" NOT NULL DEFAULT 'MANAGER',
    "status" "ReviewStatus" NOT NULL DEFAULT 'DRAFT',
    "dueDate" DATE,
    "overallRating" DECIMAL(3,2),
    "strengths" TEXT,
    "improvements" TEXT,
    "comments" TEXT,
    "submittedAt" TIMESTAMP(3),
    "finalizedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "performance_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "training_courses" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "description" TEXT,
    "category" TEXT,
    "durationHours" DECIMAL(8,2) NOT NULL DEFAULT 1,
    "isMandatory" BOOLEAN NOT NULL DEFAULT false,
    "status" "TrainingCourseStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "training_courses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "training_sessions" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "courseId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "location" TEXT,
    "capacity" INTEGER,
    "status" "TrainingSessionStatus" NOT NULL DEFAULT 'SCHEDULED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "training_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "training_enrollments" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "sessionId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "status" "EnrollmentStatus" NOT NULL DEFAULT 'ENROLLED',
    "score" DECIMAL(5,2),
    "completedAt" TIMESTAMP(3),
    "certificateId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "training_enrollments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "training_certificates" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "enrollmentId" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" DATE,

    CONSTRAINT "training_certificates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "documents" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "employeeId" UUID,
    "title" TEXT NOT NULL,
    "category" "DocumentCategory" NOT NULL DEFAULT 'OTHER',
    "visibility" "DocumentVisibility" NOT NULL DEFAULT 'PRIVATE',
    "fileName" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "checksum" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "entityType" TEXT,
    "entityId" UUID,
    "uploadedByUserId" UUID NOT NULL,
    "status" "DocumentStatus" NOT NULL DEFAULT 'ACTIVE',
    "expiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "document_access_logs" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "documentId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "action" "DocumentAccessAction" NOT NULL,
    "ipAddress" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "document_access_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "link" TEXT,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification_preferences" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "category" TEXT NOT NULL,
    "emailEnabled" BOOLEAN NOT NULL DEFAULT true,
    "inAppEnabled" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "notification_preferences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "report_exports" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "reportType" TEXT NOT NULL,
    "format" TEXT NOT NULL,
    "status" "ExportStatus" NOT NULL DEFAULT 'PENDING',
    "filters" JSONB,
    "fileName" TEXT,
    "storageKey" TEXT,
    "rowCount" INTEGER,
    "requestedByUserId" UUID NOT NULL,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "report_exports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "tenants_slug_key" ON "tenants"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "tenant_settings_tenantId_key" ON "tenant_settings"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "users_email_idx" ON "users"("email");

-- CreateIndex
CREATE INDEX "memberships_tenantId_status_idx" ON "memberships"("tenantId", "status");

-- CreateIndex
CREATE INDEX "memberships_userId_idx" ON "memberships"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "memberships_tenantId_userId_key" ON "memberships"("tenantId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "roles_tenantId_slug_key" ON "roles"("tenantId", "slug");

-- CreateIndex
CREATE UNIQUE INDEX "permissions_key_key" ON "permissions"("key");

-- CreateIndex
CREATE INDEX "role_permissions_tenantId_idx" ON "role_permissions"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "role_permissions_roleId_permissionId_key" ON "role_permissions"("roleId", "permissionId");

-- CreateIndex
CREATE INDEX "membership_roles_tenantId_idx" ON "membership_roles"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "membership_roles_membershipId_roleId_key" ON "membership_roles"("membershipId", "roleId");

-- CreateIndex
CREATE UNIQUE INDEX "invitations_tokenHash_key" ON "invitations"("tokenHash");

-- CreateIndex
CREATE INDEX "invitations_tenantId_idx" ON "invitations"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "invitations_tenantId_email_status_key" ON "invitations"("tenantId", "email", "status");

-- CreateIndex
CREATE INDEX "sessions_tenantId_userId_idx" ON "sessions"("tenantId", "userId");

-- CreateIndex
CREATE INDEX "sessions_familyId_idx" ON "sessions"("familyId");

-- CreateIndex
CREATE UNIQUE INDEX "refresh_tokens_tokenHash_key" ON "refresh_tokens"("tokenHash");

-- CreateIndex
CREATE INDEX "refresh_tokens_sessionId_idx" ON "refresh_tokens"("sessionId");

-- CreateIndex
CREATE UNIQUE INDEX "verification_tokens_tokenHash_key" ON "verification_tokens"("tokenHash");

-- CreateIndex
CREATE INDEX "verification_tokens_userId_type_idx" ON "verification_tokens"("userId", "type");

-- CreateIndex
CREATE UNIQUE INDEX "plans_code_key" ON "plans"("code");

-- CreateIndex
CREATE INDEX "subscriptions_tenantId_idx" ON "subscriptions"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "subscription_invoices_tenantId_number_key" ON "subscription_invoices"("tenantId", "number");

-- CreateIndex
CREATE INDEX "audit_logs_tenantId_createdAt_idx" ON "audit_logs"("tenantId", "createdAt");

-- CreateIndex
CREATE INDEX "audit_logs_tenantId_entityType_entityId_idx" ON "audit_logs"("tenantId", "entityType", "entityId");

-- CreateIndex
CREATE INDEX "outbox_events_status_availableAt_idx" ON "outbox_events"("status", "availableAt");

-- CreateIndex
CREATE INDEX "outbox_events_tenantId_idx" ON "outbox_events"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "idempotency_keys_tenantId_key_key" ON "idempotency_keys"("tenantId", "key");

-- CreateIndex
CREATE UNIQUE INDEX "number_sequences_tenantId_key_key" ON "number_sequences"("tenantId", "key");

-- CreateIndex
CREATE UNIQUE INDEX "locations_tenantId_code_key" ON "locations"("tenantId", "code");

-- CreateIndex
CREATE INDEX "departments_tenantId_idx" ON "departments"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "departments_tenantId_code_key" ON "departments"("tenantId", "code");

-- CreateIndex
CREATE INDEX "positions_tenantId_idx" ON "positions"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "positions_tenantId_code_key" ON "positions"("tenantId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "work_schedules_tenantId_code_key" ON "work_schedules"("tenantId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "work_schedule_days_scheduleId_dayOfWeek_key" ON "work_schedule_days"("scheduleId", "dayOfWeek");

-- CreateIndex
CREATE UNIQUE INDEX "holidays_tenantId_date_name_locationId_key" ON "holidays"("tenantId", "date", "name", "locationId");

-- CreateIndex
CREATE INDEX "employees_tenantId_status_idx" ON "employees"("tenantId", "status");

-- CreateIndex
CREATE INDEX "employees_tenantId_departmentId_idx" ON "employees"("tenantId", "departmentId");

-- CreateIndex
CREATE INDEX "employees_tenantId_managerEmployeeId_idx" ON "employees"("tenantId", "managerEmployeeId");

-- CreateIndex
CREATE UNIQUE INDEX "employees_tenantId_employeeNumber_key" ON "employees"("tenantId", "employeeNumber");

-- CreateIndex
CREATE INDEX "employment_history_tenantId_employeeId_idx" ON "employment_history"("tenantId", "employeeId");

-- CreateIndex
CREATE INDEX "emergency_contacts_tenantId_employeeId_idx" ON "emergency_contacts"("tenantId", "employeeId");

-- CreateIndex
CREATE INDEX "bank_accounts_tenantId_employeeId_idx" ON "bank_accounts"("tenantId", "employeeId");

-- CreateIndex
CREATE INDEX "attendance_sessions_tenantId_employeeId_checkInAt_idx" ON "attendance_sessions"("tenantId", "employeeId", "checkInAt");

-- CreateIndex
CREATE INDEX "attendance_sessions_tenantId_status_idx" ON "attendance_sessions"("tenantId", "status");

-- CreateIndex
CREATE INDEX "attendance_adjustments_tenantId_status_idx" ON "attendance_adjustments"("tenantId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "attendance_daily_summaries_tenantId_employeeId_date_key" ON "attendance_daily_summaries"("tenantId", "employeeId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "leave_types_tenantId_code_key" ON "leave_types"("tenantId", "code");

-- CreateIndex
CREATE INDEX "leave_policies_tenantId_leaveTypeId_idx" ON "leave_policies"("tenantId", "leaveTypeId");

-- CreateIndex
CREATE UNIQUE INDEX "leave_balances_tenantId_employeeId_leaveTypeId_year_key" ON "leave_balances"("tenantId", "employeeId", "leaveTypeId", "year");

-- CreateIndex
CREATE INDEX "leave_requests_tenantId_status_idx" ON "leave_requests"("tenantId", "status");

-- CreateIndex
CREATE INDEX "leave_requests_tenantId_employeeId_startDate_idx" ON "leave_requests"("tenantId", "employeeId", "startDate");

-- CreateIndex
CREATE UNIQUE INDEX "leave_request_days_leaveRequestId_date_key" ON "leave_request_days"("leaveRequestId", "date");

-- CreateIndex
CREATE INDEX "leave_approvals_tenantId_leaveRequestId_idx" ON "leave_approvals"("tenantId", "leaveRequestId");

-- CreateIndex
CREATE INDEX "leave_ledger_tenantId_employeeId_leaveTypeId_idx" ON "leave_ledger"("tenantId", "employeeId", "leaveTypeId");

-- CreateIndex
CREATE UNIQUE INDEX "salary_components_tenantId_code_key" ON "salary_components"("tenantId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "salary_structures_tenantId_code_key" ON "salary_structures"("tenantId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "salary_structure_components_structureId_componentId_key" ON "salary_structure_components"("structureId", "componentId");

-- CreateIndex
CREATE INDEX "employee_salary_assignments_tenantId_employeeId_effectiveFr_idx" ON "employee_salary_assignments"("tenantId", "employeeId", "effectiveFrom");

-- CreateIndex
CREATE UNIQUE INDEX "payroll_periods_tenantId_year_month_key" ON "payroll_periods"("tenantId", "year", "month");

-- CreateIndex
CREATE INDEX "payroll_runs_tenantId_periodId_idx" ON "payroll_runs"("tenantId", "periodId");

-- CreateIndex
CREATE INDEX "payroll_runs_tenantId_status_idx" ON "payroll_runs"("tenantId", "status");

-- CreateIndex
CREATE INDEX "payroll_run_employees_tenantId_employeeId_idx" ON "payroll_run_employees"("tenantId", "employeeId");

-- CreateIndex
CREATE UNIQUE INDEX "payroll_run_employees_payrollRunId_employeeId_key" ON "payroll_run_employees"("payrollRunId", "employeeId");

-- CreateIndex
CREATE INDEX "payroll_run_lines_tenantId_payrollRunId_idx" ON "payroll_run_lines"("tenantId", "payrollRunId");

-- CreateIndex
CREATE INDEX "payroll_run_lines_runEmployeeId_idx" ON "payroll_run_lines"("runEmployeeId");

-- CreateIndex
CREATE INDEX "payroll_adjustments_tenantId_payrollRunId_idx" ON "payroll_adjustments"("tenantId", "payrollRunId");

-- CreateIndex
CREATE UNIQUE INDEX "payslips_payrollRunId_employeeId_key" ON "payslips"("payrollRunId", "employeeId");

-- CreateIndex
CREATE UNIQUE INDEX "payslips_tenantId_payslipNumber_key" ON "payslips"("tenantId", "payslipNumber");

-- CreateIndex
CREATE INDEX "job_requisitions_tenantId_status_idx" ON "job_requisitions"("tenantId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "candidates_tenantId_email_key" ON "candidates"("tenantId", "email");

-- CreateIndex
CREATE INDEX "applications_tenantId_requisitionId_stage_idx" ON "applications"("tenantId", "requisitionId", "stage");

-- CreateIndex
CREATE UNIQUE INDEX "applications_candidateId_requisitionId_key" ON "applications"("candidateId", "requisitionId");

-- CreateIndex
CREATE INDEX "interviews_tenantId_applicationId_idx" ON "interviews"("tenantId", "applicationId");

-- CreateIndex
CREATE INDEX "offers_tenantId_applicationId_idx" ON "offers"("tenantId", "applicationId");

-- CreateIndex
CREATE INDEX "onboarding_templates_tenantId_idx" ON "onboarding_templates"("tenantId");

-- CreateIndex
CREATE INDEX "onboarding_template_tasks_tenantId_templateId_idx" ON "onboarding_template_tasks"("tenantId", "templateId");

-- CreateIndex
CREATE INDEX "onboarding_instances_tenantId_employeeId_idx" ON "onboarding_instances"("tenantId", "employeeId");

-- CreateIndex
CREATE INDEX "onboarding_tasks_tenantId_onboardingId_idx" ON "onboarding_tasks"("tenantId", "onboardingId");

-- CreateIndex
CREATE INDEX "offboarding_instances_tenantId_employeeId_idx" ON "offboarding_instances"("tenantId", "employeeId");

-- CreateIndex
CREATE INDEX "offboarding_tasks_tenantId_offboardingId_idx" ON "offboarding_tasks"("tenantId", "offboardingId");

-- CreateIndex
CREATE INDEX "performance_cycles_tenantId_idx" ON "performance_cycles"("tenantId");

-- CreateIndex
CREATE INDEX "goals_tenantId_employeeId_idx" ON "goals"("tenantId", "employeeId");

-- CreateIndex
CREATE INDEX "performance_reviews_tenantId_cycleId_idx" ON "performance_reviews"("tenantId", "cycleId");

-- CreateIndex
CREATE INDEX "performance_reviews_tenantId_employeeId_idx" ON "performance_reviews"("tenantId", "employeeId");

-- CreateIndex
CREATE UNIQUE INDEX "training_courses_tenantId_code_key" ON "training_courses"("tenantId", "code");

-- CreateIndex
CREATE INDEX "training_sessions_tenantId_courseId_idx" ON "training_sessions"("tenantId", "courseId");

-- CreateIndex
CREATE INDEX "training_enrollments_tenantId_employeeId_idx" ON "training_enrollments"("tenantId", "employeeId");

-- CreateIndex
CREATE UNIQUE INDEX "training_enrollments_sessionId_employeeId_key" ON "training_enrollments"("sessionId", "employeeId");

-- CreateIndex
CREATE UNIQUE INDEX "training_certificates_tenantId_number_key" ON "training_certificates"("tenantId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "documents_storageKey_key" ON "documents"("storageKey");

-- CreateIndex
CREATE INDEX "documents_tenantId_employeeId_idx" ON "documents"("tenantId", "employeeId");

-- CreateIndex
CREATE INDEX "documents_tenantId_category_idx" ON "documents"("tenantId", "category");

-- CreateIndex
CREATE INDEX "document_access_logs_tenantId_documentId_idx" ON "document_access_logs"("tenantId", "documentId");

-- CreateIndex
CREATE INDEX "notifications_tenantId_userId_readAt_idx" ON "notifications"("tenantId", "userId", "readAt");

-- CreateIndex
CREATE UNIQUE INDEX "notification_preferences_tenantId_userId_category_key" ON "notification_preferences"("tenantId", "userId", "category");

-- CreateIndex
CREATE INDEX "report_exports_tenantId_requestedByUserId_idx" ON "report_exports"("tenantId", "requestedByUserId");

-- HRMS hardening: extensions, composite foreign keys, constraints, RLS, grants
CREATE EXTENSION IF NOT EXISTS btree_gist;
ALTER TABLE "applications" ADD CONSTRAINT "uq_applications_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "attendance_adjustments" ADD CONSTRAINT "uq_attendance_adjustments_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "attendance_daily_summaries" ADD CONSTRAINT "uq_attendance_daily_summaries_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "attendance_sessions" ADD CONSTRAINT "uq_attendance_sessions_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "audit_logs" ADD CONSTRAINT "uq_audit_logs_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "bank_accounts" ADD CONSTRAINT "uq_bank_accounts_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "candidates" ADD CONSTRAINT "uq_candidates_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "departments" ADD CONSTRAINT "uq_departments_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "document_access_logs" ADD CONSTRAINT "uq_document_access_logs_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "documents" ADD CONSTRAINT "uq_documents_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "emergency_contacts" ADD CONSTRAINT "uq_emergency_contacts_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "employee_salary_assignments" ADD CONSTRAINT "uq_employee_salary_assignments_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "employees" ADD CONSTRAINT "uq_employees_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "employment_history" ADD CONSTRAINT "uq_employment_history_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "goals" ADD CONSTRAINT "uq_goals_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "holidays" ADD CONSTRAINT "uq_holidays_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "idempotency_keys" ADD CONSTRAINT "uq_idempotency_keys_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "interviews" ADD CONSTRAINT "uq_interviews_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "invitations" ADD CONSTRAINT "uq_invitations_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "job_requisitions" ADD CONSTRAINT "uq_job_requisitions_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "leave_approvals" ADD CONSTRAINT "uq_leave_approvals_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "leave_balances" ADD CONSTRAINT "uq_leave_balances_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "leave_ledger" ADD CONSTRAINT "uq_leave_ledger_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "leave_policies" ADD CONSTRAINT "uq_leave_policies_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "leave_request_days" ADD CONSTRAINT "uq_leave_request_days_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "leave_requests" ADD CONSTRAINT "uq_leave_requests_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "leave_types" ADD CONSTRAINT "uq_leave_types_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "locations" ADD CONSTRAINT "uq_locations_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "membership_roles" ADD CONSTRAINT "uq_membership_roles_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "memberships" ADD CONSTRAINT "uq_memberships_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "notification_preferences" ADD CONSTRAINT "uq_notification_preferences_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "notifications" ADD CONSTRAINT "uq_notifications_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "number_sequences" ADD CONSTRAINT "uq_number_sequences_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "offboarding_instances" ADD CONSTRAINT "uq_offboarding_instances_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "offboarding_tasks" ADD CONSTRAINT "uq_offboarding_tasks_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "offers" ADD CONSTRAINT "uq_offers_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "onboarding_instances" ADD CONSTRAINT "uq_onboarding_instances_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "onboarding_tasks" ADD CONSTRAINT "uq_onboarding_tasks_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "onboarding_template_tasks" ADD CONSTRAINT "uq_onboarding_template_tasks_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "onboarding_templates" ADD CONSTRAINT "uq_onboarding_templates_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "outbox_events" ADD CONSTRAINT "uq_outbox_events_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "payroll_adjustments" ADD CONSTRAINT "uq_payroll_adjustments_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "payroll_periods" ADD CONSTRAINT "uq_payroll_periods_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "payroll_run_employees" ADD CONSTRAINT "uq_payroll_run_employees_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "payroll_run_lines" ADD CONSTRAINT "uq_payroll_run_lines_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "payroll_runs" ADD CONSTRAINT "uq_payroll_runs_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "payslips" ADD CONSTRAINT "uq_payslips_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "performance_cycles" ADD CONSTRAINT "uq_performance_cycles_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "performance_reviews" ADD CONSTRAINT "uq_performance_reviews_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "positions" ADD CONSTRAINT "uq_positions_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "uq_refresh_tokens_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "report_exports" ADD CONSTRAINT "uq_report_exports_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "role_permissions" ADD CONSTRAINT "uq_role_permissions_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "roles" ADD CONSTRAINT "uq_roles_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "salary_components" ADD CONSTRAINT "uq_salary_components_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "salary_structure_components" ADD CONSTRAINT "uq_salary_structure_components_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "salary_structures" ADD CONSTRAINT "uq_salary_structures_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "sessions" ADD CONSTRAINT "uq_sessions_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "subscription_invoices" ADD CONSTRAINT "uq_subscription_invoices_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "subscriptions" ADD CONSTRAINT "uq_subscriptions_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "tenant_settings" ADD CONSTRAINT "uq_tenant_settings_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "training_certificates" ADD CONSTRAINT "uq_training_certificates_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "training_courses" ADD CONSTRAINT "uq_training_courses_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "training_enrollments" ADD CONSTRAINT "uq_training_enrollments_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "training_sessions" ADD CONSTRAINT "uq_training_sessions_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "verification_tokens" ADD CONSTRAINT "uq_verification_tokens_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "work_schedule_days" ADD CONSTRAINT "uq_work_schedule_days_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "work_schedules" ADD CONSTRAINT "uq_work_schedules_tenant_id_id" UNIQUE ("tenantId", "id");
ALTER TABLE "applications" ADD CONSTRAINT "fk_applications_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "attendance_adjustments" ADD CONSTRAINT "fk_attendance_adjustments_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "attendance_daily_summaries" ADD CONSTRAINT "fk_attendance_daily_summaries_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "attendance_sessions" ADD CONSTRAINT "fk_attendance_sessions_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "audit_logs" ADD CONSTRAINT "fk_audit_logs_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "bank_accounts" ADD CONSTRAINT "fk_bank_accounts_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "candidates" ADD CONSTRAINT "fk_candidates_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "departments" ADD CONSTRAINT "fk_departments_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "document_access_logs" ADD CONSTRAINT "fk_document_access_logs_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "documents" ADD CONSTRAINT "fk_documents_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "emergency_contacts" ADD CONSTRAINT "fk_emergency_contacts_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "employee_salary_assignments" ADD CONSTRAINT "fk_employee_salary_assignments_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "employees" ADD CONSTRAINT "fk_employees_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "employment_history" ADD CONSTRAINT "fk_employment_history_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "goals" ADD CONSTRAINT "fk_goals_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "holidays" ADD CONSTRAINT "fk_holidays_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "idempotency_keys" ADD CONSTRAINT "fk_idempotency_keys_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "interviews" ADD CONSTRAINT "fk_interviews_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "invitations" ADD CONSTRAINT "fk_invitations_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "job_requisitions" ADD CONSTRAINT "fk_job_requisitions_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "leave_approvals" ADD CONSTRAINT "fk_leave_approvals_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "leave_balances" ADD CONSTRAINT "fk_leave_balances_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "leave_ledger" ADD CONSTRAINT "fk_leave_ledger_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "leave_policies" ADD CONSTRAINT "fk_leave_policies_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "leave_request_days" ADD CONSTRAINT "fk_leave_request_days_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "leave_requests" ADD CONSTRAINT "fk_leave_requests_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "leave_types" ADD CONSTRAINT "fk_leave_types_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "locations" ADD CONSTRAINT "fk_locations_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "membership_roles" ADD CONSTRAINT "fk_membership_roles_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "memberships" ADD CONSTRAINT "fk_memberships_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "notification_preferences" ADD CONSTRAINT "fk_notification_preferences_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "notifications" ADD CONSTRAINT "fk_notifications_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "number_sequences" ADD CONSTRAINT "fk_number_sequences_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "offboarding_instances" ADD CONSTRAINT "fk_offboarding_instances_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "offboarding_tasks" ADD CONSTRAINT "fk_offboarding_tasks_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "offers" ADD CONSTRAINT "fk_offers_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "onboarding_instances" ADD CONSTRAINT "fk_onboarding_instances_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "onboarding_tasks" ADD CONSTRAINT "fk_onboarding_tasks_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "onboarding_template_tasks" ADD CONSTRAINT "fk_onboarding_template_tasks_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "onboarding_templates" ADD CONSTRAINT "fk_onboarding_templates_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "outbox_events" ADD CONSTRAINT "fk_outbox_events_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "payroll_adjustments" ADD CONSTRAINT "fk_payroll_adjustments_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "payroll_periods" ADD CONSTRAINT "fk_payroll_periods_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "payroll_run_employees" ADD CONSTRAINT "fk_payroll_run_employees_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "payroll_run_lines" ADD CONSTRAINT "fk_payroll_run_lines_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "payroll_runs" ADD CONSTRAINT "fk_payroll_runs_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "payslips" ADD CONSTRAINT "fk_payslips_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "performance_cycles" ADD CONSTRAINT "fk_performance_cycles_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "performance_reviews" ADD CONSTRAINT "fk_performance_reviews_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "positions" ADD CONSTRAINT "fk_positions_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "fk_refresh_tokens_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "report_exports" ADD CONSTRAINT "fk_report_exports_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "role_permissions" ADD CONSTRAINT "fk_role_permissions_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "roles" ADD CONSTRAINT "fk_roles_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "salary_components" ADD CONSTRAINT "fk_salary_components_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "salary_structure_components" ADD CONSTRAINT "fk_salary_structure_components_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "salary_structures" ADD CONSTRAINT "fk_salary_structures_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "sessions" ADD CONSTRAINT "fk_sessions_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "subscription_invoices" ADD CONSTRAINT "fk_subscription_invoices_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "subscriptions" ADD CONSTRAINT "fk_subscriptions_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "tenant_settings" ADD CONSTRAINT "fk_tenant_settings_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "training_certificates" ADD CONSTRAINT "fk_training_certificates_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "training_courses" ADD CONSTRAINT "fk_training_courses_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "training_enrollments" ADD CONSTRAINT "fk_training_enrollments_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "training_sessions" ADD CONSTRAINT "fk_training_sessions_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "verification_tokens" ADD CONSTRAINT "fk_verification_tokens_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "work_schedule_days" ADD CONSTRAINT "fk_work_schedule_days_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "work_schedules" ADD CONSTRAINT "fk_work_schedules_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "memberships" ADD CONSTRAINT "fk_memberships_employeeId" FOREIGN KEY ("tenantId", "employeeId") REFERENCES "employees"("tenantId", "id") ON DELETE NO ACTION;
ALTER TABLE "departments" ADD CONSTRAINT "fk_departments_parentId" FOREIGN KEY ("tenantId", "parentId") REFERENCES "departments"("tenantId", "id") ON DELETE NO ACTION;
ALTER TABLE "departments" ADD CONSTRAINT "fk_departments_managerEmployeeId" FOREIGN KEY ("tenantId", "managerEmployeeId") REFERENCES "employees"("tenantId", "id") ON DELETE NO ACTION;
ALTER TABLE "positions" ADD CONSTRAINT "fk_positions_departmentId" FOREIGN KEY ("tenantId", "departmentId") REFERENCES "departments"("tenantId", "id") ON DELETE NO ACTION;
ALTER TABLE "work_schedule_days" ADD CONSTRAINT "fk_work_schedule_days_scheduleId" FOREIGN KEY ("tenantId", "scheduleId") REFERENCES "work_schedules"("tenantId", "id") ON DELETE CASCADE;
ALTER TABLE "holidays" ADD CONSTRAINT "fk_holidays_locationId" FOREIGN KEY ("tenantId", "locationId") REFERENCES "locations"("tenantId", "id") ON DELETE NO ACTION;
ALTER TABLE "employees" ADD CONSTRAINT "fk_employees_departmentId" FOREIGN KEY ("tenantId", "departmentId") REFERENCES "departments"("tenantId", "id") ON DELETE NO ACTION;
ALTER TABLE "employees" ADD CONSTRAINT "fk_employees_positionId" FOREIGN KEY ("tenantId", "positionId") REFERENCES "positions"("tenantId", "id") ON DELETE NO ACTION;
ALTER TABLE "employees" ADD CONSTRAINT "fk_employees_locationId" FOREIGN KEY ("tenantId", "locationId") REFERENCES "locations"("tenantId", "id") ON DELETE NO ACTION;
ALTER TABLE "employees" ADD CONSTRAINT "fk_employees_managerEmployeeId" FOREIGN KEY ("tenantId", "managerEmployeeId") REFERENCES "employees"("tenantId", "id") ON DELETE NO ACTION;
ALTER TABLE "employees" ADD CONSTRAINT "fk_employees_workScheduleId" FOREIGN KEY ("tenantId", "workScheduleId") REFERENCES "work_schedules"("tenantId", "id") ON DELETE NO ACTION;
ALTER TABLE "employment_history" ADD CONSTRAINT "fk_employment_history_employeeId" FOREIGN KEY ("tenantId", "employeeId") REFERENCES "employees"("tenantId", "id") ON DELETE CASCADE;
ALTER TABLE "emergency_contacts" ADD CONSTRAINT "fk_emergency_contacts_employeeId" FOREIGN KEY ("tenantId", "employeeId") REFERENCES "employees"("tenantId", "id") ON DELETE CASCADE;
ALTER TABLE "bank_accounts" ADD CONSTRAINT "fk_bank_accounts_employeeId" FOREIGN KEY ("tenantId", "employeeId") REFERENCES "employees"("tenantId", "id") ON DELETE CASCADE;
ALTER TABLE "attendance_sessions" ADD CONSTRAINT "fk_attendance_sessions_employeeId" FOREIGN KEY ("tenantId", "employeeId") REFERENCES "employees"("tenantId", "id") ON DELETE NO ACTION;
ALTER TABLE "attendance_sessions" ADD CONSTRAINT "fk_attendance_sessions_scheduleId" FOREIGN KEY ("tenantId", "scheduleId") REFERENCES "work_schedules"("tenantId", "id") ON DELETE NO ACTION;
ALTER TABLE "attendance_adjustments" ADD CONSTRAINT "fk_attendance_adjustments_employeeId" FOREIGN KEY ("tenantId", "employeeId") REFERENCES "employees"("tenantId", "id") ON DELETE NO ACTION;
ALTER TABLE "attendance_daily_summaries" ADD CONSTRAINT "fk_attendance_daily_summaries_employeeId" FOREIGN KEY ("tenantId", "employeeId") REFERENCES "employees"("tenantId", "id") ON DELETE NO ACTION;
ALTER TABLE "attendance_daily_summaries" ADD CONSTRAINT "fk_attendance_daily_summaries_leaveTypeId" FOREIGN KEY ("tenantId", "leaveTypeId") REFERENCES "leave_types"("tenantId", "id") ON DELETE NO ACTION;
ALTER TABLE "leave_policies" ADD CONSTRAINT "fk_leave_policies_leaveTypeId" FOREIGN KEY ("tenantId", "leaveTypeId") REFERENCES "leave_types"("tenantId", "id") ON DELETE CASCADE;
ALTER TABLE "leave_policies" ADD CONSTRAINT "fk_leave_policies_locationId" FOREIGN KEY ("tenantId", "locationId") REFERENCES "locations"("tenantId", "id") ON DELETE NO ACTION;
ALTER TABLE "leave_balances" ADD CONSTRAINT "fk_leave_balances_employeeId" FOREIGN KEY ("tenantId", "employeeId") REFERENCES "employees"("tenantId", "id") ON DELETE CASCADE;
ALTER TABLE "leave_balances" ADD CONSTRAINT "fk_leave_balances_leaveTypeId" FOREIGN KEY ("tenantId", "leaveTypeId") REFERENCES "leave_types"("tenantId", "id") ON DELETE CASCADE;
ALTER TABLE "leave_requests" ADD CONSTRAINT "fk_leave_requests_employeeId" FOREIGN KEY ("tenantId", "employeeId") REFERENCES "employees"("tenantId", "id") ON DELETE NO ACTION;
ALTER TABLE "leave_requests" ADD CONSTRAINT "fk_leave_requests_leaveTypeId" FOREIGN KEY ("tenantId", "leaveTypeId") REFERENCES "leave_types"("tenantId", "id") ON DELETE NO ACTION;
ALTER TABLE "leave_requests" ADD CONSTRAINT "fk_leave_requests_currentApproverEmployeeId" FOREIGN KEY ("tenantId", "currentApproverEmployeeId") REFERENCES "employees"("tenantId", "id") ON DELETE NO ACTION;
ALTER TABLE "leave_request_days" ADD CONSTRAINT "fk_leave_request_days_leaveRequestId" FOREIGN KEY ("tenantId", "leaveRequestId") REFERENCES "leave_requests"("tenantId", "id") ON DELETE CASCADE;
ALTER TABLE "leave_approvals" ADD CONSTRAINT "fk_leave_approvals_leaveRequestId" FOREIGN KEY ("tenantId", "leaveRequestId") REFERENCES "leave_requests"("tenantId", "id") ON DELETE CASCADE;
ALTER TABLE "leave_approvals" ADD CONSTRAINT "fk_leave_approvals_approverEmployeeId" FOREIGN KEY ("tenantId", "approverEmployeeId") REFERENCES "employees"("tenantId", "id") ON DELETE NO ACTION;
ALTER TABLE "leave_ledger" ADD CONSTRAINT "fk_leave_ledger_employeeId" FOREIGN KEY ("tenantId", "employeeId") REFERENCES "employees"("tenantId", "id") ON DELETE CASCADE;
ALTER TABLE "leave_ledger" ADD CONSTRAINT "fk_leave_ledger_leaveTypeId" FOREIGN KEY ("tenantId", "leaveTypeId") REFERENCES "leave_types"("tenantId", "id") ON DELETE CASCADE;
ALTER TABLE "salary_structure_components" ADD CONSTRAINT "fk_salary_structure_components_structureId" FOREIGN KEY ("tenantId", "structureId") REFERENCES "salary_structures"("tenantId", "id") ON DELETE CASCADE;
ALTER TABLE "salary_structure_components" ADD CONSTRAINT "fk_salary_structure_components_componentId" FOREIGN KEY ("tenantId", "componentId") REFERENCES "salary_components"("tenantId", "id") ON DELETE NO ACTION;
ALTER TABLE "employee_salary_assignments" ADD CONSTRAINT "fk_employee_salary_assignments_employeeId" FOREIGN KEY ("tenantId", "employeeId") REFERENCES "employees"("tenantId", "id") ON DELETE NO ACTION;
ALTER TABLE "employee_salary_assignments" ADD CONSTRAINT "fk_employee_salary_assignments_structureId" FOREIGN KEY ("tenantId", "structureId") REFERENCES "salary_structures"("tenantId", "id") ON DELETE NO ACTION;
ALTER TABLE "payroll_runs" ADD CONSTRAINT "fk_payroll_runs_periodId" FOREIGN KEY ("tenantId", "periodId") REFERENCES "payroll_periods"("tenantId", "id") ON DELETE NO ACTION;
ALTER TABLE "payroll_run_employees" ADD CONSTRAINT "fk_payroll_run_employees_payrollRunId" FOREIGN KEY ("tenantId", "payrollRunId") REFERENCES "payroll_runs"("tenantId", "id") ON DELETE CASCADE;
ALTER TABLE "payroll_run_employees" ADD CONSTRAINT "fk_payroll_run_employees_employeeId" FOREIGN KEY ("tenantId", "employeeId") REFERENCES "employees"("tenantId", "id") ON DELETE NO ACTION;
ALTER TABLE "payroll_run_lines" ADD CONSTRAINT "fk_payroll_run_lines_payrollRunId" FOREIGN KEY ("tenantId", "payrollRunId") REFERENCES "payroll_runs"("tenantId", "id") ON DELETE CASCADE;
ALTER TABLE "payroll_run_lines" ADD CONSTRAINT "fk_payroll_run_lines_runEmployeeId" FOREIGN KEY ("tenantId", "runEmployeeId") REFERENCES "payroll_run_employees"("tenantId", "id") ON DELETE CASCADE;
ALTER TABLE "payroll_run_lines" ADD CONSTRAINT "fk_payroll_run_lines_componentId" FOREIGN KEY ("tenantId", "componentId") REFERENCES "salary_components"("tenantId", "id") ON DELETE NO ACTION;
ALTER TABLE "payroll_adjustments" ADD CONSTRAINT "fk_payroll_adjustments_payrollRunId" FOREIGN KEY ("tenantId", "payrollRunId") REFERENCES "payroll_runs"("tenantId", "id") ON DELETE CASCADE;
ALTER TABLE "payroll_adjustments" ADD CONSTRAINT "fk_payroll_adjustments_employeeId" FOREIGN KEY ("tenantId", "employeeId") REFERENCES "employees"("tenantId", "id") ON DELETE NO ACTION;
ALTER TABLE "payroll_adjustments" ADD CONSTRAINT "fk_payroll_adjustments_componentId" FOREIGN KEY ("tenantId", "componentId") REFERENCES "salary_components"("tenantId", "id") ON DELETE NO ACTION;
ALTER TABLE "payslips" ADD CONSTRAINT "fk_payslips_payrollRunId" FOREIGN KEY ("tenantId", "payrollRunId") REFERENCES "payroll_runs"("tenantId", "id") ON DELETE NO ACTION;
ALTER TABLE "payslips" ADD CONSTRAINT "fk_payslips_runEmployeeId" FOREIGN KEY ("tenantId", "runEmployeeId") REFERENCES "payroll_run_employees"("tenantId", "id") ON DELETE NO ACTION;
ALTER TABLE "payslips" ADD CONSTRAINT "fk_payslips_employeeId" FOREIGN KEY ("tenantId", "employeeId") REFERENCES "employees"("tenantId", "id") ON DELETE NO ACTION;
ALTER TABLE "job_requisitions" ADD CONSTRAINT "fk_job_requisitions_departmentId" FOREIGN KEY ("tenantId", "departmentId") REFERENCES "departments"("tenantId", "id") ON DELETE NO ACTION;
ALTER TABLE "job_requisitions" ADD CONSTRAINT "fk_job_requisitions_positionId" FOREIGN KEY ("tenantId", "positionId") REFERENCES "positions"("tenantId", "id") ON DELETE NO ACTION;
ALTER TABLE "job_requisitions" ADD CONSTRAINT "fk_job_requisitions_locationId" FOREIGN KEY ("tenantId", "locationId") REFERENCES "locations"("tenantId", "id") ON DELETE NO ACTION;
ALTER TABLE "job_requisitions" ADD CONSTRAINT "fk_job_requisitions_hiringManagerEmployeeId" FOREIGN KEY ("tenantId", "hiringManagerEmployeeId") REFERENCES "employees"("tenantId", "id") ON DELETE NO ACTION;
ALTER TABLE "applications" ADD CONSTRAINT "fk_applications_candidateId" FOREIGN KEY ("tenantId", "candidateId") REFERENCES "candidates"("tenantId", "id") ON DELETE CASCADE;
ALTER TABLE "applications" ADD CONSTRAINT "fk_applications_requisitionId" FOREIGN KEY ("tenantId", "requisitionId") REFERENCES "job_requisitions"("tenantId", "id") ON DELETE CASCADE;
ALTER TABLE "interviews" ADD CONSTRAINT "fk_interviews_applicationId" FOREIGN KEY ("tenantId", "applicationId") REFERENCES "applications"("tenantId", "id") ON DELETE CASCADE;
ALTER TABLE "interviews" ADD CONSTRAINT "fk_interviews_interviewerEmployeeId" FOREIGN KEY ("tenantId", "interviewerEmployeeId") REFERENCES "employees"("tenantId", "id") ON DELETE NO ACTION;
ALTER TABLE "offers" ADD CONSTRAINT "fk_offers_applicationId" FOREIGN KEY ("tenantId", "applicationId") REFERENCES "applications"("tenantId", "id") ON DELETE CASCADE;
ALTER TABLE "offers" ADD CONSTRAINT "fk_offers_positionId" FOREIGN KEY ("tenantId", "positionId") REFERENCES "positions"("tenantId", "id") ON DELETE NO ACTION;
ALTER TABLE "offers" ADD CONSTRAINT "fk_offers_departmentId" FOREIGN KEY ("tenantId", "departmentId") REFERENCES "departments"("tenantId", "id") ON DELETE NO ACTION;
ALTER TABLE "onboarding_templates" ADD CONSTRAINT "fk_onboarding_templates_departmentId" FOREIGN KEY ("tenantId", "departmentId") REFERENCES "departments"("tenantId", "id") ON DELETE NO ACTION;
ALTER TABLE "onboarding_template_tasks" ADD CONSTRAINT "fk_onboarding_template_tasks_templateId" FOREIGN KEY ("tenantId", "templateId") REFERENCES "onboarding_templates"("tenantId", "id") ON DELETE CASCADE;
ALTER TABLE "onboarding_instances" ADD CONSTRAINT "fk_onboarding_instances_employeeId" FOREIGN KEY ("tenantId", "employeeId") REFERENCES "employees"("tenantId", "id") ON DELETE NO ACTION;
ALTER TABLE "onboarding_instances" ADD CONSTRAINT "fk_onboarding_instances_templateId" FOREIGN KEY ("tenantId", "templateId") REFERENCES "onboarding_templates"("tenantId", "id") ON DELETE NO ACTION;
ALTER TABLE "onboarding_tasks" ADD CONSTRAINT "fk_onboarding_tasks_onboardingId" FOREIGN KEY ("tenantId", "onboardingId") REFERENCES "onboarding_instances"("tenantId", "id") ON DELETE CASCADE;
ALTER TABLE "offboarding_instances" ADD CONSTRAINT "fk_offboarding_instances_employeeId" FOREIGN KEY ("tenantId", "employeeId") REFERENCES "employees"("tenantId", "id") ON DELETE NO ACTION;
ALTER TABLE "offboarding_tasks" ADD CONSTRAINT "fk_offboarding_tasks_offboardingId" FOREIGN KEY ("tenantId", "offboardingId") REFERENCES "offboarding_instances"("tenantId", "id") ON DELETE CASCADE;
ALTER TABLE "goals" ADD CONSTRAINT "fk_goals_cycleId" FOREIGN KEY ("tenantId", "cycleId") REFERENCES "performance_cycles"("tenantId", "id") ON DELETE NO ACTION;
ALTER TABLE "goals" ADD CONSTRAINT "fk_goals_employeeId" FOREIGN KEY ("tenantId", "employeeId") REFERENCES "employees"("tenantId", "id") ON DELETE NO ACTION;
ALTER TABLE "performance_reviews" ADD CONSTRAINT "fk_performance_reviews_cycleId" FOREIGN KEY ("tenantId", "cycleId") REFERENCES "performance_cycles"("tenantId", "id") ON DELETE NO ACTION;
ALTER TABLE "performance_reviews" ADD CONSTRAINT "fk_performance_reviews_employeeId" FOREIGN KEY ("tenantId", "employeeId") REFERENCES "employees"("tenantId", "id") ON DELETE NO ACTION;
ALTER TABLE "performance_reviews" ADD CONSTRAINT "fk_performance_reviews_reviewerEmployeeId" FOREIGN KEY ("tenantId", "reviewerEmployeeId") REFERENCES "employees"("tenantId", "id") ON DELETE NO ACTION;
ALTER TABLE "training_sessions" ADD CONSTRAINT "fk_training_sessions_courseId" FOREIGN KEY ("tenantId", "courseId") REFERENCES "training_courses"("tenantId", "id") ON DELETE CASCADE;
ALTER TABLE "training_enrollments" ADD CONSTRAINT "fk_training_enrollments_sessionId" FOREIGN KEY ("tenantId", "sessionId") REFERENCES "training_sessions"("tenantId", "id") ON DELETE CASCADE;
ALTER TABLE "training_enrollments" ADD CONSTRAINT "fk_training_enrollments_employeeId" FOREIGN KEY ("tenantId", "employeeId") REFERENCES "employees"("tenantId", "id") ON DELETE NO ACTION;
ALTER TABLE "training_certificates" ADD CONSTRAINT "fk_training_certificates_enrollmentId" FOREIGN KEY ("tenantId", "enrollmentId") REFERENCES "training_enrollments"("tenantId", "id") ON DELETE CASCADE;
ALTER TABLE "documents" ADD CONSTRAINT "fk_documents_employeeId" FOREIGN KEY ("tenantId", "employeeId") REFERENCES "employees"("tenantId", "id") ON DELETE NO ACTION;
ALTER TABLE "document_access_logs" ADD CONSTRAINT "fk_document_access_logs_documentId" FOREIGN KEY ("tenantId", "documentId") REFERENCES "documents"("tenantId", "id") ON DELETE CASCADE;
ALTER TABLE "membership_roles" ADD CONSTRAINT "fk_membership_roles_membershipId" FOREIGN KEY ("tenantId", "membershipId") REFERENCES "memberships"("tenantId", "id") ON DELETE CASCADE;
ALTER TABLE "membership_roles" ADD CONSTRAINT "fk_membership_roles_roleId" FOREIGN KEY ("tenantId", "roleId") REFERENCES "roles"("tenantId", "id") ON DELETE CASCADE;
ALTER TABLE "role_permissions" ADD CONSTRAINT "fk_role_permissions_roleId" FOREIGN KEY ("tenantId", "roleId") REFERENCES "roles"("tenantId", "id") ON DELETE CASCADE;
ALTER TABLE "invitations" ADD CONSTRAINT "fk_invitations_roleId" FOREIGN KEY ("tenantId", "roleId") REFERENCES "roles"("tenantId", "id") ON DELETE NO ACTION;
ALTER TABLE "sessions" ADD CONSTRAINT "fk_sessions_membershipId" FOREIGN KEY ("tenantId", "membershipId") REFERENCES "memberships"("tenantId", "id") ON DELETE CASCADE;
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "fk_refresh_tokens_sessionId" FOREIGN KEY ("tenantId", "sessionId") REFERENCES "sessions"("tenantId", "id") ON DELETE CASCADE;
ALTER TABLE "subscription_invoices" ADD CONSTRAINT "fk_subscription_invoices_subscriptionId" FOREIGN KEY ("tenantId", "subscriptionId") REFERENCES "subscriptions"("tenantId", "id") ON DELETE CASCADE;
ALTER TABLE "memberships" ADD CONSTRAINT "fk_memberships_userId" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE;
ALTER TABLE "employees" ADD CONSTRAINT "fk_employees_userId" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL;
ALTER TABLE "invitations" ADD CONSTRAINT "fk_invitations_invitedByUserId" FOREIGN KEY ("invitedByUserId") REFERENCES "users"("id") ON DELETE NO ACTION;
ALTER TABLE "sessions" ADD CONSTRAINT "fk_sessions_userId" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE;
ALTER TABLE "verification_tokens" ADD CONSTRAINT "fk_verification_tokens_userId" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE;
ALTER TABLE "subscriptions" ADD CONSTRAINT "fk_subscriptions_planId" FOREIGN KEY ("planId") REFERENCES "plans"("id") ON DELETE NO ACTION;
ALTER TABLE "audit_logs" ADD CONSTRAINT "fk_audit_logs_actorUserId" FOREIGN KEY ("actorUserId") REFERENCES "users"("id") ON DELETE SET NULL;
ALTER TABLE "role_permissions" ADD CONSTRAINT "fk_role_permissions_permissionId" FOREIGN KEY ("permissionId") REFERENCES "permissions"("id") ON DELETE CASCADE;
ALTER TABLE "leave_approvals" ADD CONSTRAINT "fk_leave_approvals_approverUserId" FOREIGN KEY ("approverUserId") REFERENCES "users"("id") ON DELETE SET NULL;
ALTER TABLE "payroll_runs" ADD CONSTRAINT "fk_payroll_runs_preparedByUserId" FOREIGN KEY ("preparedByUserId") REFERENCES "users"("id") ON DELETE NO ACTION;
ALTER TABLE "payroll_runs" ADD CONSTRAINT "fk_payroll_runs_approvedByUserId" FOREIGN KEY ("approvedByUserId") REFERENCES "users"("id") ON DELETE NO ACTION;
ALTER TABLE "payroll_runs" ADD CONSTRAINT "fk_payroll_runs_finalizedByUserId" FOREIGN KEY ("finalizedByUserId") REFERENCES "users"("id") ON DELETE NO ACTION;
ALTER TABLE "payroll_adjustments" ADD CONSTRAINT "fk_payroll_adjustments_createdByUserId" FOREIGN KEY ("createdByUserId") REFERENCES "users"("id") ON DELETE NO ACTION;
ALTER TABLE "job_requisitions" ADD CONSTRAINT "fk_job_requisitions_createdByUserId" FOREIGN KEY ("createdByUserId") REFERENCES "users"("id") ON DELETE SET NULL;
ALTER TABLE "offers" ADD CONSTRAINT "fk_offers_createdByUserId" FOREIGN KEY ("createdByUserId") REFERENCES "users"("id") ON DELETE SET NULL;
ALTER TABLE "documents" ADD CONSTRAINT "fk_documents_uploadedByUserId" FOREIGN KEY ("uploadedByUserId") REFERENCES "users"("id") ON DELETE NO ACTION;
ALTER TABLE "document_access_logs" ADD CONSTRAINT "fk_document_access_logs_userId" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE NO ACTION;
ALTER TABLE "notifications" ADD CONSTRAINT "fk_notifications_userId" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE;
ALTER TABLE "notification_preferences" ADD CONSTRAINT "fk_notification_preferences_userId" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE;
ALTER TABLE "report_exports" ADD CONSTRAINT "fk_report_exports_requestedByUserId" FOREIGN KEY ("requestedByUserId") REFERENCES "users"("id") ON DELETE NO ACTION;
ALTER TABLE "employee_salary_assignments" ADD CONSTRAINT "fk_employee_salary_assignments_createdByUserId" FOREIGN KEY ("createdByUserId") REFERENCES "users"("id") ON DELETE SET NULL;
ALTER TABLE "employment_history" ADD CONSTRAINT "fk_employment_history_createdByUserId" FOREIGN KEY ("createdByUserId") REFERENCES "users"("id") ON DELETE SET NULL;
ALTER TABLE "attendance_sessions" ADD CONSTRAINT "fk_attendance_sessions_createdByUserId" FOREIGN KEY ("createdByUserId") REFERENCES "users"("id") ON DELETE SET NULL;
ALTER TABLE "attendance_adjustments" ADD CONSTRAINT "fk_attendance_adjustments_reviewedByUserId" FOREIGN KEY ("reviewedByUserId") REFERENCES "users"("id") ON DELETE SET NULL;
ALTER TABLE "leave_ledger" ADD CONSTRAINT "fk_leave_ledger_createdByUserId" FOREIGN KEY ("createdByUserId") REFERENCES "users"("id") ON DELETE SET NULL;

CREATE UNIQUE INDEX "attendance_sessions_one_active_per_employee"
  ON "attendance_sessions"("tenantId", "employeeId")
  WHERE "status" = 'ACTIVE' AND "checkOutAt" IS NULL;

CREATE UNIQUE INDEX "payroll_runs_one_active_per_period"
  ON "payroll_runs"("tenantId", "periodId")
  WHERE "status" IN ('DRAFT','CALCULATING','CALCULATED','PENDING_APPROVAL','APPROVED');

ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_no_overlap"
  EXCLUDE USING gist (
    "tenantId" WITH =,
    "employeeId" WITH =,
    daterange("startDate", "endDate", '[]') WITH &&
  ) WHERE ("status" IN ('PENDING', 'APPROVED'));

ALTER TABLE "employee_salary_assignments" ADD CONSTRAINT "employee_salary_no_overlap"
  EXCLUDE USING gist (
    "tenantId" WITH =,
    "employeeId" WITH =,
    daterange("effectiveFrom", COALESCE("effectiveTo", 'infinity'::date), '[]') WITH &&
  ) WHERE ("status" = 'ACTIVE');

CREATE OR REPLACE FUNCTION prevent_finalized_payroll_run_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."status" = 'FINALIZED' THEN
    RAISE EXCEPTION 'Finalized payroll runs are immutable';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER payroll_runs_immutable
  BEFORE UPDATE OR DELETE ON "payroll_runs"
  FOR EACH ROW EXECUTE FUNCTION prevent_finalized_payroll_run_change();

CREATE OR REPLACE FUNCTION prevent_payslip_mutation() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Payslips are immutable once issued';
END;
$$;
CREATE TRIGGER payslips_immutable
  BEFORE UPDATE OR DELETE ON "payslips"
  FOR EACH ROW EXECUTE FUNCTION prevent_payslip_mutation();

CREATE OR REPLACE FUNCTION prevent_finalized_child_change() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  run_status "PayrollRunStatus";
BEGIN
  SELECT "status" INTO run_status FROM "payroll_runs" WHERE "id" = OLD."payrollRunId";
  IF run_status = 'FINALIZED' THEN
    RAISE EXCEPTION 'Finalized payroll data is immutable';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER payroll_run_employees_immutable
  BEFORE UPDATE OR DELETE ON "payroll_run_employees"
  FOR EACH ROW EXECUTE FUNCTION prevent_finalized_child_change();
CREATE TRIGGER payroll_run_lines_immutable
  BEFORE UPDATE OR DELETE ON "payroll_run_lines"
  FOR EACH ROW EXECUTE FUNCTION prevent_finalized_child_change();

-- Row level security for every tenant-owned table
ALTER TABLE "applications" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "applications" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_applications" ON "applications" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "attendance_adjustments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "attendance_adjustments" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_attendance_adjustments" ON "attendance_adjustments" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "attendance_daily_summaries" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "attendance_daily_summaries" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_attendance_daily_summaries" ON "attendance_daily_summaries" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "attendance_sessions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "attendance_sessions" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_attendance_sessions" ON "attendance_sessions" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "audit_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "audit_logs" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_audit_logs" ON "audit_logs" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "bank_accounts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "bank_accounts" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_bank_accounts" ON "bank_accounts" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "candidates" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "candidates" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_candidates" ON "candidates" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "departments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "departments" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_departments" ON "departments" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "document_access_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "document_access_logs" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_document_access_logs" ON "document_access_logs" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "documents" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "documents" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_documents" ON "documents" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "emergency_contacts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "emergency_contacts" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_emergency_contacts" ON "emergency_contacts" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "employee_salary_assignments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "employee_salary_assignments" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_employee_salary_assignments" ON "employee_salary_assignments" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "employees" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "employees" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_employees" ON "employees" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "employment_history" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "employment_history" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_employment_history" ON "employment_history" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "goals" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "goals" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_goals" ON "goals" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "holidays" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "holidays" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_holidays" ON "holidays" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "idempotency_keys" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "idempotency_keys" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_idempotency_keys" ON "idempotency_keys" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "interviews" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "interviews" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_interviews" ON "interviews" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "invitations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "invitations" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_invitations" ON "invitations" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "job_requisitions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "job_requisitions" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_job_requisitions" ON "job_requisitions" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "leave_approvals" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "leave_approvals" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_leave_approvals" ON "leave_approvals" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "leave_balances" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "leave_balances" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_leave_balances" ON "leave_balances" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "leave_ledger" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "leave_ledger" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_leave_ledger" ON "leave_ledger" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "leave_policies" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "leave_policies" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_leave_policies" ON "leave_policies" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "leave_request_days" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "leave_request_days" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_leave_request_days" ON "leave_request_days" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "leave_requests" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "leave_requests" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_leave_requests" ON "leave_requests" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "leave_types" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "leave_types" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_leave_types" ON "leave_types" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "locations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "locations" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_locations" ON "locations" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "membership_roles" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "membership_roles" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_membership_roles" ON "membership_roles" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "memberships" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "memberships" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_memberships" ON "memberships" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "notification_preferences" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "notification_preferences" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_notification_preferences" ON "notification_preferences" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "notifications" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "notifications" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_notifications" ON "notifications" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "number_sequences" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "number_sequences" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_number_sequences" ON "number_sequences" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "offboarding_instances" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "offboarding_instances" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_offboarding_instances" ON "offboarding_instances" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "offboarding_tasks" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "offboarding_tasks" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_offboarding_tasks" ON "offboarding_tasks" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "offers" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "offers" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_offers" ON "offers" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "onboarding_instances" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "onboarding_instances" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_onboarding_instances" ON "onboarding_instances" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "onboarding_tasks" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "onboarding_tasks" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_onboarding_tasks" ON "onboarding_tasks" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "onboarding_template_tasks" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "onboarding_template_tasks" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_onboarding_template_tasks" ON "onboarding_template_tasks" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "onboarding_templates" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "onboarding_templates" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_onboarding_templates" ON "onboarding_templates" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "outbox_events" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "outbox_events" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_outbox_events" ON "outbox_events" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "payroll_adjustments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "payroll_adjustments" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_payroll_adjustments" ON "payroll_adjustments" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "payroll_periods" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "payroll_periods" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_payroll_periods" ON "payroll_periods" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "payroll_run_employees" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "payroll_run_employees" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_payroll_run_employees" ON "payroll_run_employees" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "payroll_run_lines" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "payroll_run_lines" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_payroll_run_lines" ON "payroll_run_lines" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "payroll_runs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "payroll_runs" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_payroll_runs" ON "payroll_runs" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "payslips" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "payslips" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_payslips" ON "payslips" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "performance_cycles" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "performance_cycles" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_performance_cycles" ON "performance_cycles" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "performance_reviews" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "performance_reviews" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_performance_reviews" ON "performance_reviews" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "positions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "positions" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_positions" ON "positions" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "refresh_tokens" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "refresh_tokens" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_refresh_tokens" ON "refresh_tokens" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "report_exports" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "report_exports" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_report_exports" ON "report_exports" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "role_permissions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "role_permissions" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_role_permissions" ON "role_permissions" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "roles" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "roles" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_roles" ON "roles" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "salary_components" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "salary_components" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_salary_components" ON "salary_components" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "salary_structure_components" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "salary_structure_components" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_salary_structure_components" ON "salary_structure_components" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "salary_structures" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "salary_structures" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_salary_structures" ON "salary_structures" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "sessions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "sessions" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_sessions" ON "sessions" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "subscription_invoices" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "subscription_invoices" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_subscription_invoices" ON "subscription_invoices" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "subscriptions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "subscriptions" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_subscriptions" ON "subscriptions" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "tenant_settings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "tenant_settings" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_tenant_settings" ON "tenant_settings" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "training_certificates" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "training_certificates" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_training_certificates" ON "training_certificates" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "training_courses" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "training_courses" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_training_courses" ON "training_courses" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "training_enrollments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "training_enrollments" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_training_enrollments" ON "training_enrollments" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "training_sessions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "training_sessions" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_training_sessions" ON "training_sessions" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "verification_tokens" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "verification_tokens" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_verification_tokens" ON "verification_tokens" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "work_schedule_days" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "work_schedule_days" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_work_schedule_days" ON "work_schedule_days" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE "work_schedules" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "work_schedules" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_work_schedules" ON "work_schedules" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

CREATE OR REPLACE FUNCTION app_lookup_memberships_by_email(p_email text)
RETURNS TABLE(user_id uuid, tenant_id uuid, tenant_slug text, membership_id uuid)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT u."id", m."tenantId", t."slug", m."id"
  FROM "users" u
  JOIN "memberships" m ON m."userId" = u."id"
  JOIN "tenants" t ON t."id" = m."tenantId"
  WHERE lower(u."email") = lower(p_email)
    AND u."status" = 'ACTIVE'
    AND m."status" = 'ACTIVE'
    AND t."deletedAt" IS NULL;
$$;
REVOKE ALL ON FUNCTION app_lookup_memberships_by_email(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_lookup_memberships_by_email(text) TO hrms_app;

GRANT USAGE ON SCHEMA public TO hrms_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO hrms_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO hrms_app;
REVOKE UPDATE, DELETE ON "audit_logs", "leave_ledger", "document_access_logs", "payslips" FROM hrms_app;
