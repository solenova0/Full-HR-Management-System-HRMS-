import { z } from "zod";
import { idSchema, isoDateSchema, paginationQuerySchema, partialSchema } from "./common";

export const attendanceCheckInSchema = z.object({
  employeeId: idSchema.optional(),
  notes: z.string().trim().max(500).optional(),
  source: z.enum(["WEB", "MOBILE", "BIOMETRIC", "IMPORT", "MANUAL"]).default("WEB"),
});
export const attendanceCheckOutSchema = z.object({
  employeeId: idSchema.optional(),
  notes: z.string().trim().max(500).optional(),
});
export const attendanceListQuerySchema = paginationQuerySchema.extend({
  employeeId: idSchema.optional(),
  from: isoDateSchema.optional(),
  to: isoDateSchema.optional(),
  status: z.enum(["ACTIVE", "COMPLETED", "ADJUSTED"]).optional(),
});
export const attendanceAdjustmentSchema = z.object({
  employeeId: idSchema.optional(),
  date: isoDateSchema,
  requestedCheckInAt: z.iso.datetime({ offset: true }),
  requestedCheckOutAt: z.iso.datetime({ offset: true }),
  reason: z.string().trim().min(3).max(1000),
});
export const attendanceAdjustmentDecisionSchema = z.object({
  decision: z.enum(["APPROVED", "REJECTED"]),
  note: z.string().trim().max(1000).optional(),
});

export const accrualMethods = ["MONTHLY_ACCRUAL", "ANNUAL_GRANT", "PER_HOUR_WORKED"] as const;
export const accrualFrequencies = ["MONTHLY", "ANNUAL", "PER_PAY_PERIOD"] as const;

export const createLeaveTypeSchema = z.object({
  name: z.string().trim().min(1).max(80),
  code: z.string().trim().min(1).max(30),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#2563eb"),
  requiresApproval: z.boolean().default(true),
  allowHalfDay: z.boolean().default(true),
  requiresDocumentAfterDays: z.coerce.number().int().min(0).max(365).default(0),
  description: z.string().trim().max(500).optional(),
});
export const updateLeaveTypeSchema = partialSchema(createLeaveTypeSchema);

export const createLeavePolicySchema = z.object({
  leaveTypeId: idSchema,
  locationId: idSchema.nullable().optional(),
  employmentType: z.enum(["FULL_TIME", "PART_TIME", "CONTRACT", "INTERN", "TEMPORARY"]).nullable().optional(),
  accrualMethod: z.enum(accrualMethods).default("MONTHLY_ACCRUAL"),
  accrualFrequency: z.enum(accrualFrequencies).default("MONTHLY"),
  accrualRateDays: z.coerce.number().min(0).max(365).default(1.75),
  entitlementDays: z.coerce.number().min(0).max(365).default(21),
  maxCarryOverDays: z.coerce.number().min(0).max(365).default(5),
  carryOverExpiryMonths: z.coerce.number().int().min(0).max(24).default(3),
  probationEligible: z.boolean().default(false),
  negativeBalanceAllowed: z.boolean().default(false),
  effectiveFrom: isoDateSchema,
  effectiveTo: isoDateSchema.nullable().optional(),
});
export const updateLeavePolicySchema = partialSchema(createLeavePolicySchema);

export const createLeaveRequestSchema = z
  .object({
    leaveTypeId: idSchema,
    startDate: isoDateSchema,
    endDate: isoDateSchema,
    startHalfDay: z.boolean().default(false),
    endHalfDay: z.boolean().default(false),
    reason: z.string().trim().min(3).max(1000),
    handoverNote: z.string().trim().max(1000).optional(),
  })
  .refine((v) => v.startDate <= v.endDate, { message: "endDate must be on or after startDate", path: ["endDate"] });
export type CreateLeaveRequestInput = z.infer<typeof createLeaveRequestSchema>;

export const leaveDecisionSchema = z.object({
  decision: z.enum(["APPROVED", "REJECTED"]),
  note: z.string().trim().max(1000).optional(),
});
export const leaveListQuerySchema = paginationQuerySchema.extend({
  employeeId: idSchema.optional(),
  status: z.enum(["PENDING", "APPROVED", "REJECTED", "CANCELLED"]).optional(),
  leaveTypeId: idSchema.optional(),
  from: isoDateSchema.optional(),
  to: isoDateSchema.optional(),
});
export const leaveBalanceQuerySchema = z.object({
  employeeId: idSchema.optional(),
  year: z.coerce.number().int().min(2000).max(2100).optional(),
});
