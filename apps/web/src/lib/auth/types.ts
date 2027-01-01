import type { AuthUserContext, EmployeeLite } from "@/lib/api/client";

export interface AuthSessionData {
  accessToken: string;
  expiresIn: number;
  sessionExpiresAt?: string;
  context: AuthUserContext;
  employee?: EmployeeLite | null;
}

export interface TenantSelectionData {
  requiresTenantSelection: true;
  tenantSelectionToken: string;
  tenants: { id: string; slug: string; name: string }[];
  expiresIn: number;
}

export interface MfaChallengeData {
  requiresMfa: true;
  mfaToken: string;
  expiresIn: number;
}

export interface MfaEnrollmentChallengeData {
  requiresMfaEnrollment: true;
  enrollmentToken: string;
  expiresIn: number;
}

export interface MfaEnrollmentSetup {
  secret: string;
  otpauthUrl: string;
  expiresAt: string;
  issuer: string;
}

export const TENANT_SELECTION_STORAGE_KEY = "hrms_tenant_selection";
export const MFA_ENROLLMENT_STORAGE_KEY = "hrms_mfa_enrollment";
