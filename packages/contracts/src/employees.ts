import { z } from "zod";
import { idSchema, isoDateSchema, paginationQuerySchema, partialSchema } from "./common";

export const employmentTypes = ["FULL_TIME", "PART_TIME", "CONTRACT", "INTERN", "TEMPORARY"] as const;
export const employeeStatuses = [
  "DRAFT",
  "ACTIVE",
  "PROBATION",
  "ON_LEAVE",
  "SUSPENDED",
  "TERMINATED",
] as const;

export const createEmployeeSchema = z.object({
  employeeNumber: z.string().trim().min(1).max(40).optional(),
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  email: z.email().max(320).nullable().optional(),
  personalEmail: z.email().max(320).nullable().optional(),
  phone: z.string().trim().max(40).nullable().optional(),
  dateOfBirth: isoDateSchema.nullable().optional(),
  gender: z.string().trim().max(40).nullable().optional(),
  nationalId: z.string().trim().max(80).nullable().optional(),
  addressLine1: z.string().trim().max(240).nullable().optional(),
  addressLine2: z.string().trim().max(240).nullable().optional(),
  city: z.string().trim().max(120).nullable().optional(),
  state: z.string().trim().max(120).nullable().optional(),
  postalCode: z.string().trim().max(30).nullable().optional(),
  country: z.string().trim().max(120).nullable().optional(),
  departmentId: idSchema.nullable().optional(),
  positionId: idSchema.nullable().optional(),
  locationId: idSchema.nullable().optional(),
  managerEmployeeId: idSchema.nullable().optional(),
  workScheduleId: idSchema.nullable().optional(),
  employmentType: z.enum(employmentTypes).default("FULL_TIME"),
  hireDate: isoDateSchema,
  probationEndDate: isoDateSchema.nullable().optional(),
  status: z.enum(employeeStatuses).default("ACTIVE"),
});
export type CreateEmployeeInput = z.infer<typeof createEmployeeSchema>;
export const updateEmployeeSchema = partialSchema(createEmployeeSchema);

export const employeeListQuerySchema = paginationQuerySchema.extend({
  status: z.enum(employeeStatuses).optional(),
  departmentId: idSchema.optional(),
  positionId: idSchema.optional(),
  locationId: idSchema.optional(),
  managerEmployeeId: idSchema.optional(),
  employmentType: z.enum(employmentTypes).optional(),
});

export const emergencyContactSchema = z.object({
  name: z.string().trim().min(1).max(120),
  relationship: z.string().trim().min(1).max(60),
  phone: z.string().trim().min(3).max(40),
  email: z.email().max(320).optional(),
  isPrimary: z.boolean().default(false),
});

export const bankAccountSchema = z.object({
  bankName: z.string().trim().min(1).max(120),
  accountName: z.string().trim().min(1).max(120),
  accountNumber: z.string().trim().min(4).max(64),
  routingNumber: z.string().trim().max(64).optional(),
  iban: z.string().trim().max(64).optional(),
  currency: z.string().length(3).default("USD"),
  isPrimary: z.boolean().default(true),
});

export const terminateEmployeeSchema = z.object({
  terminationDate: isoDateSchema,
  terminationType: z.enum(["RESIGNATION", "DISMISSAL", "END_OF_CONTRACT", "RETIREMENT", "OTHER"]),
  reason: z.string().trim().min(3).max(1000),
});
export type TerminateEmployeeInput = z.infer<typeof terminateEmployeeSchema>;

export const changeEmploymentSchema = z.object({
  effectiveDate: isoDateSchema,
  changeType: z.enum([
    "HIRE",
    "PROMOTION",
    "TRANSFER",
    "SALARY_CHANGE",
    "POSITION_CHANGE",
    "MANAGER_CHANGE",
    "STATUS_CHANGE",
    "TERMINATION",
  ]),
  departmentId: idSchema.nullable().optional(),
  positionId: idSchema.nullable().optional(),
  locationId: idSchema.nullable().optional(),
  managerEmployeeId: idSchema.nullable().optional(),
  note: z.string().trim().max(1000).optional(),
});
