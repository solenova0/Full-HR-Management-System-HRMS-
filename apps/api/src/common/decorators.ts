import { createParamDecorator, ExecutionContext, SetMetadata } from "@nestjs/common";
import type { DataScope } from "@hrms/contracts";

export const IS_PUBLIC_KEY = "hrms:isPublic";
export const PERMISSIONS_KEY = "hrms:permissions";
export const ANY_PERMISSIONS_KEY = "hrms:anyPermissions";
export const RATE_LIMIT_KEY = "hrms:rateLimit";

export interface RateLimitOptions {
  limit: number;
  windowSeconds: number;
}

export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
export const RequirePermissions = (...permissions: string[]) => SetMetadata(PERMISSIONS_KEY, permissions);
export const RequireAnyPermission = (...permissions: string[]) => SetMetadata(ANY_PERMISSIONS_KEY, permissions);
export const RateLimit = (limit: number, windowSeconds: number) =>
  SetMetadata(RATE_LIMIT_KEY, { limit, windowSeconds } satisfies RateLimitOptions);

export interface AuthUser {
  userId: string;
  tenantId: string;
  membershipId: string;
  sessionId: string;
  email: string;
  firstName: string;
  lastName: string;
  roles: { id: string; slug: string; name: string; dataScope: DataScope }[];
  permissions: string[];
  dataScope: DataScope;
  employeeId: string | null;
}

export const CurrentUser = createParamDecorator((_data: unknown, ctx: ExecutionContext): AuthUser => {
  const req = ctx.switchToHttp().getRequest<{ user: AuthUser }>();
  return req.user;
});
