import { z } from "zod";
import { decimalStringSchema, idSchema, isoDateSchema, paginationQuerySchema, partialSchema } from "./common";

export const componentTypes = ["EARNING", "DEDUCTION", "EMPLOYER_CONTRIBUTION"] as const;
export const calculationTypes = ["FIXED", "PERCENTAGE", "PER_UNIT"] as const;

export const createSalaryComponentSchema = z.object({
  name: z.string().trim().min(1).max(100),
  code: z.string().trim().min(1).max(30),
  type: z.enum(componentTypes),
  calculationType: z.enum(calculationTypes).default("FIXED"),
  defaultAmount: decimalStringSchema.default("0"),
  defaultPercentage: decimalStringSchema.default("0"),
  taxable: z.boolean().default(true),
  pensionable: z.boolean().default(false),
  isActive: z.boolean().default(true),
  sortOrder: z.coerce.number().int().min(0).max(999).default(0),
  description: z.string().trim().max(500).optional(),
});
export const updateSalaryComponentSchema = partialSchema(createSalaryComponentSchema);

export const structureComponentSchema = z.object({
  componentId: idSchema,
  amountOverride: decimalStringSchema.nullable().optional(),
  percentageOverride: decimalStringSchema.nullable().optional(),
  sortOrder: z.coerce.number().int().min(0).max(999).default(0),
});
export const createSalaryStructureSchema = z.object({
  name: z.string().trim().min(1).max(120),
  code: z.string().trim().min(1).max(30),
  description: z.string().trim().max(500).optional(),
  status: z.enum(["DRAFT", "ACTIVE", "ARCHIVED"]).default("DRAFT"),
  components: z.array(structureComponentSchema).min(1).max(50),
});
export const updateSalaryStructureSchema = partialSchema(createSalaryStructureSchema);

export const createSalaryAssignmentSchema = z.object({
  employeeId: idSchema,
  structureId: idSchema,
  baseSalary: decimalStringSchema,
  currency: z.string().length(3).default("USD"),
  effectiveFrom: isoDateSchema,
  effectiveTo: isoDateSchema.nullable().optional(),
});
export const updateSalaryAssignmentSchema = partialSchema(createSalaryAssignmentSchema);

export const createPayrollPeriodSchema = z.object({
  year: z.coerce.number().int().min(2000).max(2100),
  month: z.coerce.number().int().min(1).max(12),
  startDate: isoDateSchema,
  endDate: isoDateSchema,
  payDate: isoDateSchema,
});
export const createPayrollRunSchema = z.object({
  periodId: idSchema,
  name: z.string().trim().min(2).max(120).optional(),
});
export const payrollRunDecisionSchema = z.object({
  note: z.string().trim().max(1000).optional(),
});
export const payrollAdjustmentSchema = z.object({
  employeeId: idSchema,
  componentId: idSchema.nullable().optional(),
  description: z.string().trim().min(2).max(200),
  amount: decimalStringSchema,
  kind: z.enum(["ADDITION", "DEDUCTION"]),
  reason: z.string().trim().min(2).max(1000),
});
export const finalSettlementAdjustmentSchema = payrollAdjustmentSchema
  .omit({ employeeId: true })
  .extend({ payrollRunId: idSchema });
export const payrollListQuerySchema = paginationQuerySchema.extend({
  employeeId: idSchema.optional(),
  status: z.string().optional(),
  periodId: idSchema.optional(),
});

export const deductionRules = z.array(z.object({ threshold: decimalStringSchema, ratePercent: decimalStringSchema })).optional();

export const payrollRulesSchema = z.object({
  effectiveFrom: isoDateSchema.optional(),
  currency: z.string().trim().length(3).optional(),
  rounding: z
    .object({
      scale: z.coerce.number().int().min(0).max(2),
      mode: z.enum(["HALF_UP", "HALF_EVEN", "DOWN"]),
    })
    .partial()
    .optional(),
  proration: z
    .object({
      enabled: z.boolean(),
      hoursPerDay: z.coerce.number().positive().max(24),
    })
    .partial()
    .optional(),
  overtime: z
    .object({
      enabled: z.boolean(),
      multiplier: decimalStringSchema,
    })
    .partial()
    .optional(),
  taxPolicy: z
    .object({
      mode: z.enum(["NONE", "FLAT", "PROGRESSIVE"]),
      ratePercent: decimalStringSchema,
      standardDeduction: decimalStringSchema,
      brackets: z
        .array(
          z.object({
            upTo: decimalStringSchema.nullable(),
            ratePercent: decimalStringSchema,
          }),
        )
        .max(50),
    })
    .partial()
    .optional(),
  pensionPolicy: z
    .object({
      enabled: z.boolean(),
      employeeRatePercent: decimalStringSchema,
      employerRatePercent: decimalStringSchema,
      capBase: decimalStringSchema.nullable(),
    })
    .partial()
    .optional(),
  unpaidLeaveTypeCodes: z.array(z.string().trim().min(1).max(30)).max(50).optional(),
  finalSettlement: z
    .object({
      leaveEncashmentEnabled: z.boolean(),
      gratuityEnabled: z.boolean(),
      gratuityDaysPerYear: decimalStringSchema,
      gratuityEligibilityMonths: z.coerce.number().int().min(0).max(120),
    })
    .partial()
    .optional(),
});

export const payslipListQuerySchema = paginationQuerySchema.extend({
  employeeId: idSchema.optional(),
  payrollRunId: idSchema.optional(),
  from: isoDateSchema.optional(),
  to: isoDateSchema.optional(),
});
