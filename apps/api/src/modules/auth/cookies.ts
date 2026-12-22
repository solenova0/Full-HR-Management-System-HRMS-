import { timingSafeEqual } from "node:crypto";
import type { Request, Response } from "express";
import type { ConfigService } from "@nestjs/config";
import { CSRF_COOKIE_NAME, CSRF_HEADER_NAME, REFRESH_COOKIE_NAME } from "@hrms/config";
import { forbidden, unauthorized } from "../../common/errors";

export function setAuthCookies(
  res: Response,
  config: ConfigService,
  refreshToken: string,
  csrfToken: string,
  refreshTtlMs: number,
): void {
  const secure = config.get<string>("COOKIE_SECURE") === "true";
  res.cookie(REFRESH_COOKIE_NAME, refreshToken, {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: "/api/v1/auth",
    maxAge: refreshTtlMs,
  });
  res.cookie(CSRF_COOKIE_NAME, csrfToken, {
    httpOnly: false,
    secure,
    sameSite: "lax",
    path: "/",
    maxAge: refreshTtlMs,
  });
}

export function clearAuthCookies(res: Response, config: ConfigService): void {
  const secure = config.get<string>("COOKIE_SECURE") === "true";
  res.clearCookie(REFRESH_COOKIE_NAME, { path: "/api/v1/auth", httpOnly: true, secure, sameSite: "lax" });
  res.clearCookie(CSRF_COOKIE_NAME, { path: "/", httpOnly: false, secure, sameSite: "lax" });
}

export function readRefreshCookie(req: Request): string | null {
  const value = req.cookies?.[REFRESH_COOKIE_NAME];
  return typeof value === "string" && value.length > 20 ? value : null;
}

export function assertCsrf(req: Request): void {
  const cookie = req.cookies?.[CSRF_COOKIE_NAME];
  const header = req.header(CSRF_HEADER_NAME);
  if (typeof cookie !== "string" || !header || cookie.length < 16) {
    throw forbidden("CSRF_INVALID", "Missing or invalid CSRF token");
  }
  const a = Buffer.from(cookie);
  const b = Buffer.from(header);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    throw forbidden("CSRF_INVALID", "Missing or invalid CSRF token");
  }
}

export function requireRefreshCookie(req: Request): string {
  const token = readRefreshCookie(req);
  if (!token) throw unauthorized("REFRESH_TOKEN_MISSING", "Refresh session is missing");
  return token;
}
