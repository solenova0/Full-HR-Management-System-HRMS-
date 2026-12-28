import { z } from "zod";
import { decimalStringSchema, idSchema, isoDateSchema, paginationQuerySchema, partialSchema } from "./common";

export const createRequisitionSchema = z.object({
  title: z.string().trim().min(2).max(140),
  departmentId: idSchema.nullable().optional(),
  positionId: idSchema.nullable().optional(),
  locationId: idSchema.nullable().optional(),
  hiringManagerEmployeeId: idSchema.nullable().optional(),
  employmentType: z.enum(["FULL_TIME", "PART_TIME", "CONTRACT", "INTERN", "TEMPORARY"]).default("FULL_TIME"),
  openings: z.coerce.number().int().min(1).max(100).default(1),
  description: z.string().trim().min(10).max(5000),
  requirements: z.string().trim().max(5000).optional(),
  salaryMin: decimalStringSchema.nullable().optional(),
  salaryMax: decimalStringSchema.nullable().optional(),
  currency: z.string().length(3).default("USD"),
  status: z.enum(["DRAFT", "OPEN", "ON_HOLD", "CLOSED", "CANCELLED"]).default("OPEN"),
  closesAt: isoDateSchema.nullable().optional(),
});
export const updateRequisitionSchema = partialSchema(createRequisitionSchema);

export const createCandidateSchema = z.object({
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  email: z.email().max(320),
  phone: z.string().trim().max(40).optional(),
  source: z.string().trim().max(80).optional(),
  resumeUrl: z.string().trim().max(500).optional(),
});
export const updateCandidateSchema = partialSchema(createCandidateSchema);

export const createApplicationSchema = z.object({
  candidateId: idSchema,
  requisitionId: idSchema,
  notes: z.string().trim().max(2000).optional(),
});
export const updateApplicationStageSchema = z.object({
  stage: z.enum(["APPLIED", "SCREENING", "INTERVIEW", "OFFER", "HIRED", "REJECTED", "WITHDRAWN"]),
  notes: z.string().trim().max(2000).optional(),
});
export const createInterviewSchema = z.object({
  applicationId: idSchema,
  interviewerEmployeeId: idSchema,
  scheduledAt: z.iso.datetime({ offset: true }),
  durationMinutes: z.coerce.number().int().min(15).max(480).default(60),
  mode: z.enum(["ONSITE", "VIDEO", "PHONE"]).default("VIDEO"),
  notes: z.string().trim().max(2000).optional(),
});
export const interviewFeedbackSchema = z.object({
  score: z.coerce.number().int().min(1).max(5),
  recommendation: z.enum(["STRONG_HIRE", "HIRE", "NEUTRAL", "NO_HIRE"]),
  feedback: z.string().trim().min(5).max(5000),
});
export const createOfferSchema = z.object({
  applicationId: idSchema,
  positionId: idSchema.nullable().optional(),
  departmentId: idSchema.nullable().optional(),
  baseSalary: decimalStringSchema,
  currency: z.string().length(3).default("USD"),
  startDate: isoDateSchema,
  expiresAt: isoDateSchema,
  notes: z.string().trim().max(2000).optional(),
});
export const offerDecisionSchema = z.object({
  decision: z.enum(["ACCEPTED", "DECLINED", "WITHDRAWN"]),
  note: z.string().trim().max(1000).optional(),
});
export const hireOfferSchema = z.object({
  employeeNumber: z.string().trim().min(1).max(40).optional(),
  workScheduleId: idSchema.nullable().optional(),
});

export const onboardingTemplateSchema = z.object({
  name: z.string().trim().min(2).max(120),
  departmentId: idSchema.nullable().optional(),
  tasks: z
    .array(
      z.object({
        title: z.string().trim().min(2).max(160),
        description: z.string().trim().max(1000).optional(),
        category: z.enum(["DOCUMENTS", "IT", "HR", "COMPLIANCE", "TRAINING", "OTHER"]).default("HR"),
        dueOffsetDays: z.coerce.number().int().min(0).max(365).default(0),
        assigneeRole: z.enum(["HR", "MANAGER", "EMPLOYEE", "IT"]).default("HR"),
      }),
    )
    .min(1)
    .max(50),
});
export const updateOnboardingTemplateSchema = partialSchema(onboardingTemplateSchema).extend({
  isActive: z.boolean().optional(),
});
export const createOnboardingSchema = z.object({
  employeeId: idSchema,
  templateId: idSchema,
  startDate: isoDateSchema,
});
export const onboardingTaskUpdateSchema = z.object({
  status: z.enum(["PENDING", "IN_PROGRESS", "COMPLETED", "BLOCKED"]),
});

export const createOffboardingSchema = z.object({
  employeeId: idSchema,
  lastWorkingDate: isoDateSchema,
  reason: z.enum(["RESIGNATION", "DISMISSAL", "END_OF_CONTRACT", "RETIREMENT", "OTHER"]),
  tasks: z
    .array(
      z.object({
        title: z.string().trim().min(2).max(160),
        category: z.enum(["ASSETS", "ACCESS", "FINAL_PAY", "DOCUMENTS", "HR"]).default("HR"),
        assigneeRole: z.enum(["HR", "MANAGER", "EMPLOYEE", "IT", "FINANCE"]).default("HR"),
      }),
    )
    .min(1)
    .max(50),
});
export const offboardingTaskUpdateSchema = onboardingTaskUpdateSchema;

export const exitInterviewResponseValueSchema = z.union([
  z.string().trim().max(4000),
  z.number().finite(),
  z.boolean(),
]);
export const exitInterviewResponsesSchema = z
  .record(z.string().min(1).max(100), exitInterviewResponseValueSchema)
  .refine((responses) => Object.keys(responses).length <= 50, { message: "At most 50 responses are allowed" });
export const recordExitInterviewSchema = z.object({
  interviewDate: isoDateSchema,
  responses: exitInterviewResponsesSchema.default({}),
  overallFeedback: z.string().trim().max(4000).nullable().optional(),
  rehireEligible: z.boolean().nullable().optional(),
});

export const createPerformanceCycleSchema = z.object({
  name: z.string().trim().min(2).max(120),
  startDate: isoDateSchema,
  endDate: isoDateSchema,
  status: z.enum(["DRAFT", "ACTIVE", "CLOSED"]).default("DRAFT"),
});
export const updatePerformanceCycleSchema = partialSchema(createPerformanceCycleSchema);
export const createGoalSchema = z.object({
  cycleId: idSchema.nullable().optional(),
  employeeId: idSchema,
  title: z.string().trim().min(2).max(200),
  description: z.string().trim().max(2000).optional(),
  target: z.string().trim().max(200),
  weight: z.coerce.number().min(1).max(100).default(100),
  dueDate: isoDateSchema.nullable().optional(),
});
export const updateGoalSchema = partialSchema(createGoalSchema).extend({
  progress: z.coerce.number().min(0).max(100).optional(),
  status: z.enum(["DRAFT", "ACTIVE", "COMPLETED", "CANCELLED"]).optional(),
});
export const createPerformanceReviewSchema = z.object({
  cycleId: idSchema,
  employeeId: idSchema,
  reviewerEmployeeId: idSchema,
  type: z.enum(["SELF", "MANAGER", "PEER", "UPWARD"]).default("MANAGER"),
  dueDate: isoDateSchema.nullable().optional(),
});
export const submitReviewSchema = z.object({
  overallRating: z.coerce.number().min(1).max(5),
  strengths: z.string().trim().max(3000).optional(),
  improvements: z.string().trim().max(3000).optional(),
  comments: z.string().trim().max(3000).optional(),
  status: z.enum(["DRAFT", "SUBMITTED", "FINALIZED"]).default("SUBMITTED"),
});

export const createTrainingCourseSchema = z.object({
  title: z.string().trim().min(2).max(160),
  code: z.string().trim().min(1).max(30),
  description: z.string().trim().max(3000).optional(),
  category: z.string().trim().max(80).optional(),
  durationHours: z.coerce.number().min(0).max(1000).default(1),
  isMandatory: z.boolean().default(false),
  status: z.enum(["DRAFT", "ACTIVE", "ARCHIVED"]).default("ACTIVE"),
});
export const updateTrainingCourseSchema = partialSchema(createTrainingCourseSchema);
export const createTrainingSessionSchema = z.object({
  courseId: idSchema,
  title: z.string().trim().min(2).max(160),
  startsAt: z.iso.datetime({ offset: true }),
  endsAt: z.iso.datetime({ offset: true }),
  location: z.string().trim().max(200).optional(),
  capacity: z.coerce.number().int().min(1).max(10000).optional(),
});
export const updateTrainingSessionSchema = partialSchema(createTrainingSessionSchema).extend({
  status: z.enum(["SCHEDULED", "IN_PROGRESS", "COMPLETED", "CANCELLED"]).optional(),
});
export const enrollTrainingSchema = z.object({
  sessionId: idSchema,
  employeeId: idSchema.optional(),
});
export const completeTrainingSchema = z.object({
  status: z.enum(["COMPLETED", "NO_SHOW", "CANCELLED"]).default("COMPLETED"),
  score: z.coerce.number().min(0).max(100).optional(),
});
export const applicationStages = ["APPLIED", "SCREENING", "INTERVIEW", "OFFER", "HIRED", "REJECTED", "WITHDRAWN"] as const;

export const talentListQuerySchema = paginationQuerySchema.extend({
  status: z.string().optional(),
  stage: z.enum(applicationStages).optional(),
  employeeId: idSchema.optional(),
  requisitionId: idSchema.optional(),
  candidateId: idSchema.optional(),
  applicationId: idSchema.optional(),
  cycleId: idSchema.optional(),
  reviewerEmployeeId: idSchema.optional(),
  courseId: idSchema.optional(),
  sessionId: idSchema.optional(),
});
