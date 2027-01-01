import { z } from "zod";
import { emailSchema, passwordSchema, tenantSlugSchema, idSchema, partialSchema } from "./common";
import { roleSlugSchema } from "./rbac";

export const registerCompanySchema = z.object({
  companyName: z.string().trim().min(2).max(120),
  slug: tenantSlugSchema,
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  email: emailSchema,
  password: passwordSchema,
  timezone: z.string().min(1).max(80).default("UTC"),
  currency: z.string().length(3).default("USD"),
});
export type RegisterCompanyInput = z.infer<typeof registerCompanySchema>;

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(128),
  tenantSlug: z.string().trim().toLowerCase().optional(),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const selectTenantSchema = z.object({
  tenantSelectionToken: z.string().min(10),
  tenantId: idSchema,
});
export type SelectTenantInput = z.infer<typeof selectTenantSchema>;

export const refreshSchema = z.object({}).strict();
export const logoutSchema = z.object({}).strict();

export const inviteMemberSchema = z.object({
  email: emailSchema,
  roleId: idSchema.optional(),
  roleSlug: roleSlugSchema.optional(),
  firstName: z.string().trim().min(1).max(80).optional(),
  lastName: z.string().trim().min(1).max(80).optional(),
}).refine((v) => Boolean(v.roleId || v.roleSlug), {
  message: "roleId or roleSlug is required",
  path: ["roleId"],
});
export type InviteMemberInput = z.infer<typeof inviteMemberSchema>;

export const acceptInvitationSchema = z.object({
  token: z.string().min(20),
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  password: passwordSchema,
});
export type AcceptInvitationInput = z.infer<typeof acceptInvitationSchema>;

export const forgotPasswordSchema = z.object({ email: emailSchema });
export const resendVerificationSchema = z.object({ email: emailSchema });
export const mfaVerifySchema = z.object({
  mfaToken: z.string().min(10),
  code: z.string().trim().min(6).max(20),
  tenantSlug: z.string().trim().toLowerCase().optional(),
});
export const mfaConfirmSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Enter the 6-digit authenticator code"),
});
export const mfaEnrollmentTokenSchema = z.object({
  enrollmentToken: z.string().min(10),
});
export const mfaConfirmEnrollmentSchema = z.object({
  enrollmentToken: z.string().min(10),
  code: z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit authenticator code"),
});
export const mfaDisableSchema = z.object({
  password: z.string().min(1).max(128),
  code: z.string().trim().min(6).max(20),
});
export const mfaRegenerateRecoveryCodesSchema = mfaDisableSchema;
export type MfaVerifyInput = z.infer<typeof mfaVerifySchema>;
export type MfaConfirmInput = z.infer<typeof mfaConfirmSchema>;
export type MfaDisableInput = z.infer<typeof mfaDisableSchema>;
export type MfaEnrollmentTokenInput = z.infer<typeof mfaEnrollmentTokenSchema>;
export type MfaConfirmEnrollmentInput = z.infer<typeof mfaConfirmEnrollmentSchema>;
export const resetPasswordSchema = z.object({
  token: z.string().min(20),
  password: passwordSchema,
});
export const verifyEmailSchema = z.object({ token: z.string().min(20) });
export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: passwordSchema,
});
export const updateProfileSchema = z.object({
  firstName: z.string().trim().min(1).max(80).optional(),
  lastName: z.string().trim().min(1).max(80).optional(),
  phone: z.string().trim().max(40).nullable().optional(),
  locale: z.string().trim().max(20).optional(),
});
export const updateMemberSchema = z.object({
  roleIds: z.array(idSchema).min(1).max(10).optional(),
  status: z.enum(["ACTIVE", "SUSPENDED"]).optional(),
});
export const createRoleSchema = z.object({
  name: z.string().trim().min(2).max(80),
  slug: z
    .string()
    .trim()
    .min(2)
    .max(60)
    .regex(/^[a-z0-9_]+$/),
  description: z.string().trim().max(300).optional(),
  dataScope: z.enum(["SELF", "TEAM", "DEPARTMENT", "LOCATION", "TENANT"]),
  permissionIds: z.array(z.string().min(3).max(80)).max(200),
});
export type CreateRoleInput = z.infer<typeof createRoleSchema>;
export const updateRoleSchema = partialSchema(createRoleSchema);
