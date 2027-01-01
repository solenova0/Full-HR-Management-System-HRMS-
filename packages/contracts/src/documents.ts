import { z } from "zod";
import { idSchema, paginationQuerySchema } from "./common";

export const documentCategories = [
  "IDENTITY",
  "CONTRACT",
  "EDUCATION",
  "CERTIFICATION",
  "PAYROLL",
  "POLICY",
  "MEDICAL",
  "OTHER",
] as const;
export const documentVisibilities = ["PRIVATE", "MANAGERS", "HR", "TENANT"] as const;
export const documentStatuses = ["ACTIVE", "ARCHIVED", "QUARANTINED"] as const;
export const documentScanStatuses = ["PENDING", "CLEAN", "INFECTED", "FAILED", "SKIPPED"] as const;

export const updateDocumentSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  category: z.enum(documentCategories).optional(),
  visibility: z.enum(documentVisibilities).optional(),
  employeeId: idSchema.nullable().optional(),
  expiresAt: z.string().datetime({ offset: true }).nullable().optional(),
});

export const documentListQuerySchema = paginationQuerySchema.extend({
  employeeId: idSchema.optional(),
  category: z.enum(documentCategories).optional(),
  visibility: z.enum(documentVisibilities).optional(),
  status: z.enum(documentStatuses).optional(),
  scanStatus: z.enum(documentScanStatuses).optional(),
});

export const notificationCategories = [
  "LEAVE",
  "ATTENDANCE",
  "PAYROLL",
  "RECRUITMENT",
  "ONBOARDING",
  "OFFBOARDING",
  "PERFORMANCE",
  "TRAINING",
  "SYSTEM",
] as const;

export const notificationListQuerySchema = paginationQuerySchema.extend({
  unreadOnly: z.enum(["true", "false"]).transform((v) => v === "true").optional(),
});

export const updateNotificationPreferencesSchema = z.object({
  preferences: z
    .array(
      z.object({
        category: z.enum(notificationCategories),
        emailEnabled: z.boolean(),
        inAppEnabled: z.boolean(),
      }),
    )
    .min(1)
    .max(20),
});

export const sendNotificationSchema = z.object({
  userIds: z.array(idSchema).min(1).max(500).optional(),
  category: z.enum(notificationCategories).default("SYSTEM"),
  title: z.string().trim().min(1).max(160),
  body: z.string().trim().min(1).max(2000),
  link: z.string().trim().max(500).optional(),
});

export const settingsUpdateSchema = z.object({
  companyName: z.string().trim().min(2).max(120).optional(),
  timezone: z.string().trim().min(1).max(80).optional(),
  currency: z.string().length(3).optional(),
  locale: z.string().trim().max(20).optional(),
  weekStartDay: z.coerce.number().int().min(0).max(6).optional(),
  fiscalYearStartMonth: z.coerce.number().int().min(1).max(12).optional(),
  dateFormat: z.string().trim().max(30).optional(),
  features: z.record(z.string(), z.boolean()).optional(),
  branding: z
    .object({
      primaryColor: z.string().max(30).optional(),
      logoUrl: z.string().url().max(500).optional().nullable(),
    })
    .optional(),
});
export type SettingsUpdateInput = z.infer<typeof settingsUpdateSchema>;

export const reportQuerySchema = z.object({
  type: z.enum([
    "HEADCOUNT",
    "TURNOVER",
    "ATTENDANCE",
    "LEAVE",
    "PAYROLL",
    "RECRUITMENT",
    "TRAINING",
    "PERFORMANCE",
    "OFFBOARDING",
  ]),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  format: z.enum(["json", "csv", "xlsx", "pdf"]).default("json"),
});
export const createPlanSchema = z.object({
  name: z.string().trim().min(2).max(80),
  code: z.string().trim().min(2).max(30),
  description: z.string().trim().max(500).optional(),
  employeeLimit: z.coerce.number().int().min(1).max(100000).default(25),
  storageLimitMb: z.coerce.number().int().min(100).max(1000000).default(1024),
  priceMonthly: z.string().regex(/^\d+(\.\d{1,2})?$/).default("0.00"),
  features: z.record(z.string(), z.boolean()).default({}),
  isActive: z.boolean().default(true),
});
export const updateSubscriptionSchema = z.object({
  planId: idSchema,
  seats: z.coerce.number().int().min(1).max(100000).optional(),
  billingCycle: z.enum(["MONTHLY", "ANNUAL"]).optional(),
  status: z.enum(["ACTIVE", "CANCELLED", "PAST_DUE", "TRIAL"]).optional(),
});

export const createSubscriptionInvoiceSchema = z.object({
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export const subscriptionInvoiceListQuerySchema = paginationQuerySchema.extend({
  status: z.enum(["DRAFT", "OPEN", "PAID", "VOID", "PAST_DUE"]).optional(),
});

export const auditListQuerySchema = paginationQuerySchema.extend({
  action: z.string().trim().max(120).optional(),
  entityType: z.string().trim().max(80).optional(),
  entityId: idSchema.optional(),
  actorUserId: idSchema.optional(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});
