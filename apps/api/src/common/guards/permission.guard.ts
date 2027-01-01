import { CanActivate, ExecutionContext, Injectable } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Request } from "express";
import { ANY_PERMISSIONS_KEY, IS_PUBLIC_KEY, PERMISSIONS_KEY, type AuthUser } from "../decorators";
import { forbidden, unauthorized } from "../errors";

@Injectable()
export class PermissionGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;
    const required = this.reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const anyRequired = this.reflector.getAllAndOverride<string[]>(ANY_PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if ((!required || required.length === 0) && (!anyRequired || anyRequired.length === 0)) return true;
    const request = context.switchToHttp().getRequest<Request & { user?: AuthUser }>();
    if (!request.user) throw unauthorized("AUTHENTICATION_REQUIRED");
    const missing = (required ?? []).filter((permission) => !request.user?.permissions.includes(permission));
    if (missing.length > 0) {
      throw forbidden("MISSING_PERMISSION", `Missing permission: ${missing.join(", ")}`);
    }
    if (anyRequired && anyRequired.length > 0 && !anyRequired.some((permission) => request.user?.permissions.includes(permission))) {
      throw forbidden("MISSING_PERMISSION", `Missing one of permissions: ${anyRequired.join(", ")}`);
    }
    return true;
  }
}
