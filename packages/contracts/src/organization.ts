import { z } from "zod";
import { idSchema, isoDateSchema, paginationQuerySchema, partialSchema } from "./common";

export const createLocationSchema = z.object({
  name: z.string().trim().min(1).max(120),
  code: z.string().trim().min(1).max(30),
  addressLine1: z.string().trim().max(240).optional(),
  addressLine2: z.string().trim().max(240).optional(),
  city: z.string().trim().max(120).optional(),
  state: z.string().trim().max(120).optional(),
  postalCode: z.string().trim().max(30).optional(),
  country: z.string().trim().max(120).optional(),
  timezone: z.string().trim().min(1).max(80).default("UTC"),
});
export const updateLocationSchema = partialSchema(createLocationSchema);

export const createDepartmentSchema = z.object({
  name: z.string().trim().min(1).max(120),
  code: z.string().trim().min(1).max(30),
  parentId: idSchema.nullable().optional(),
  managerEmployeeId: idSchema.nullable().optional(),
  description: z.string().trim().max(500).optional(),
});
export const updateDepartmentSchema = partialSchema(createDepartmentSchema);

export const createPositionSchema = z.object({
  title: z.string().trim().min(1).max(120),
  code: z.string().trim().min(1).max(30),
  departmentId: idSchema.nullable().optional(),
  grade: z.string().trim().max(40).optional(),
  description: z.string().trim().max(500).optional(),
});
export const updatePositionSchema = partialSchema(createPositionSchema);

export const createScheduleSchema = z.object({
  name: z.string().trim().min(1).max(120),
  code: z.string().trim().min(1).max(30),
  timezone: z.string().trim().min(1).max(80).default("UTC"),
  weeklyHours: z.coerce.number().min(1).max(80).default(40),
  isDefault: z.boolean().default(false),
  days: z
    .array(
      z.object({
        dayOfWeek: z.coerce.number().int().min(0).max(6),
        isWorkingDay: z.boolean().default(true),
        startTime: z.string().regex(/^\d{2}:\d{2}$/).default("09:00"),
        endTime: z.string().regex(/^\d{2}:\d{2}$/).default("17:00"),
        breakMinutes: z.coerce.number().int().min(0).max(240).default(60),
      }),
    )
    .min(1)
    .max(7),
});
export const updateScheduleSchema = partialSchema(createScheduleSchema);

export const createHolidaySchema = z.object({
  name: z.string().trim().min(1).max(120),
  date: isoDateSchema,
  locationId: idSchema.nullable().optional(),
  recurring: z.boolean().default(false),
});
export const updateHolidaySchema = partialSchema(createHolidaySchema);

export const organizationListQuerySchema = paginationQuerySchema.extend({
  locationId: idSchema.optional(),
  departmentId: idSchema.optional(),
  parentId: idSchema.optional(),
});
