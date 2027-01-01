import type { ExecutionContext } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { ANY_PERMISSIONS_KEY, IS_PUBLIC_KEY, PERMISSIONS_KEY, type AuthUser } from "../decorators";
import { PermissionGuard } from "./permission.guard";

function contextFor(user?: Partial<AuthUser>): ExecutionContext {
  return {
    getHandler: () => undefined,
    getClass: () => undefined,
    switchToHttp: () => ({
      getRequest: () => ({ user }),
    }),
  } as unknown as ExecutionContext;
}

function reflectorWith(metadata: Record<string, unknown>): Reflector {
  return {
    getAllAndOverride: (key: string) => metadata[key],
  } as unknown as Reflector;
}

const user = { permissions: ["attendance:read_team"] } as AuthUser;

describe("PermissionGuard", () => {
  it("allows public routes and routes without permission metadata", () => {
    expect(new PermissionGuard(reflectorWith({ [IS_PUBLIC_KEY]: true })).canActivate(contextFor())).toBe(true);
    expect(new PermissionGuard(reflectorWith({})).canActivate(contextFor())).toBe(true);
  });

  it("requires every permission when all-of metadata is present", () => {
    const guard = new PermissionGuard(reflectorWith({ [PERMISSIONS_KEY]: ["attendance:read_team", "attendance:approve"] }));
    expect(() => guard.canActivate(contextFor(user))).toThrow(/attendance:approve/);
    expect(guard.canActivate(contextFor({ permissions: ["attendance:read_team", "attendance:approve"] } as AuthUser))).toBe(true);
  });

  it("accepts one matching permission when any-of metadata is present", () => {
    const guard = new PermissionGuard(
      reflectorWith({ [ANY_PERMISSIONS_KEY]: ["attendance:read_self", "attendance:read_team", "attendance:read_all"] }),
    );
    expect(guard.canActivate(contextFor(user))).toBe(true);
    expect(() => guard.canActivate(contextFor({ permissions: ["leave:read_self"] } as AuthUser))).toThrow(/Missing one of permissions/);
  });

  it("combines all-of and any-of requirements", () => {
    const guard = new PermissionGuard(
      reflectorWith({
        [PERMISSIONS_KEY]: ["attendance:read_team"],
        [ANY_PERMISSIONS_KEY]: ["attendance:read_self", "attendance:approve"],
      }),
    );
    expect(() => guard.canActivate(contextFor(user))).toThrow();
    expect(guard.canActivate(contextFor({ permissions: ["attendance:read_team", "attendance:approve"] } as AuthUser))).toBe(true);
  });

  it("rejects unauthenticated requests to protected routes", () => {
    const guard = new PermissionGuard(reflectorWith({ [ANY_PERMISSIONS_KEY]: ["attendance:read_self"] }));
    expect(() => guard.canActivate(contextFor())).toThrow(/Authentication required|AUTHENTICATION_REQUIRED/);
  });
});
