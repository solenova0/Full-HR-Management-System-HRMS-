import { z } from "zod";

export const dataScopes = ["SELF", "TEAM", "DEPARTMENT", "LOCATION", "TENANT"] as const;
export type DataScope = (typeof dataScopes)[number];

export const systemRoleSlugs = [
  "owner",
  "admin",
  "hr_manager",
  "payroll_officer",
  "recruiter",
  "manager",
  "employee",
] as const;
export type SystemRoleSlug = (typeof systemRoleSlugs)[number];

export const permissionIds = [
  "organization:read",
  "organization:manage",
  "employee:read",
  "employee:create",
  "employee:update",
  "employee:archive",
  "employee:export",
  "document:read",
  "document:manage",
  "document:download_any",
  "schedule:read",
  "schedule:manage",
  "attendance:read_self",
  "attendance:read_team",
  "attendance:read_all",
  "attendance:manage",
  "attendance:approve",
  "leave:read_self",
  "leave:request",
  "leave:read_team",
  "leave:read_all",
  "leave:manage",
  "leave:approve",
  "payroll:read_self",
  "payroll:read_all",
  "payroll:manage",
  "payroll:approve",
  "payroll:finalize",
  "recruitment:read",
  "recruitment:manage",
  "recruitment:hire",
  "onboarding:read",
  "onboarding:manage",
  "performance:read_self",
  "performance:read_all",
  "performance:manage",
  "training:read",
  "training:manage",
  "report:read",
  "report:export",
  "notification:read",
  "notification:manage",
  "settings:read",
  "settings:manage",
  "billing:read",
  "billing:manage",
  "audit:read",
  "user:manage",
  "role:manage",
  "invitation:manage",
] as const;
export type PermissionId = (typeof permissionIds)[number];

export const permissionMeta: Record<PermissionId, { module: string; action: string; description: string }> =
  Object.fromEntries(
    permissionIds.map((id) => {
      const [module, action] = id.split(":");
      return [
        id,
        {
          module: module ?? id,
          action: action ?? "",
          description: `Allows ${action} on ${module}`,
        },
      ];
    }),
  ) as Record<PermissionId, { module: string; action: string; description: string }>;

const all = [...permissionIds];

export const rolePermissionMap: Record<SystemRoleSlug, PermissionId[]> = {
  owner: all,
  admin: all,
  hr_manager: [
    "organization:read",
    "organization:manage",
    "employee:read",
    "employee:create",
    "employee:update",
    "employee:archive",
    "employee:export",
    "document:read",
    "document:manage",
    "document:download_any",
    "schedule:read",
    "schedule:manage",
    "attendance:read_self",
    "attendance:read_team",
    "attendance:read_all",
    "attendance:manage",
    "attendance:approve",
    "leave:read_self",
    "leave:request",
    "leave:read_team",
    "leave:read_all",
    "leave:manage",
    "leave:approve",
    "recruitment:read",
    "recruitment:manage",
    "recruitment:hire",
    "onboarding:read",
    "onboarding:manage",
    "performance:read_self",
    "performance:read_all",
    "performance:manage",
    "training:read",
    "training:manage",
    "report:read",
    "report:export",
    "notification:read",
    "notification:manage",
    "settings:read",
    "audit:read",
    "user:manage",
    "invitation:manage",
  ],
  payroll_officer: [
    "organization:read",
    "employee:read",
    "document:read",
    "attendance:read_all",
    "leave:read_all",
    "onboarding:read",
    "payroll:read_self",
    "payroll:read_all",
    "payroll:manage",
    "payroll:approve",
    "report:read",
    "report:export",
    "notification:read",
    "settings:read",
  ],
  recruiter: [
    "organization:read",
    "employee:read",
    "recruitment:read",
    "recruitment:manage",
    "recruitment:hire",
    "onboarding:read",
    "onboarding:manage",
    "training:read",
    "report:read",
    "notification:read",
    "settings:read",
  ],
  manager: [
    "organization:read",
    "employee:read",
    "document:read",
    "schedule:read",
    "attendance:read_self",
    "attendance:read_team",
    "attendance:read_all",
    "attendance:approve",
    "leave:read_self",
    "leave:request",
    "leave:read_team",
    "leave:approve",
    "payroll:read_self",
    "recruitment:read",
    "onboarding:read",
    "performance:read_self",
    "performance:read_all",
    "performance:manage",
    "training:read",
    "training:manage",
    "report:read",
    "notification:read",
    "settings:read",
  ],
  employee: [
    "organization:read",
    "schedule:read",
    "attendance:read_self",
    "leave:read_self",
    "leave:request",
    "payroll:read_self",
    "document:read",
    "onboarding:read",
    "performance:read_self",
    "training:read",
    "notification:read",
    "settings:read",
  ],
};

export const roleScopeMap: Record<SystemRoleSlug, DataScope> = {
  owner: "TENANT",
  admin: "TENANT",
  hr_manager: "TENANT",
  payroll_officer: "TENANT",
  recruiter: "TENANT",
  manager: "TEAM",
  employee: "SELF",
};

export const scopeRank: Record<DataScope, number> = {
  SELF: 1,
  TEAM: 2,
  DEPARTMENT: 3,
  LOCATION: 4,
  TENANT: 5,
};

export function highestScope(scopes: DataScope[]): DataScope {
  let best: DataScope = "SELF";
  for (const scope of scopes) {
    if (scopeRank[scope] > scopeRank[best]) best = scope;
  }
  return best;
}

export const roleSlugSchema = z.enum(systemRoleSlugs);
export const dataScopeSchema = z.enum(dataScopes);
