import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { ZodValidationException } from "nestjs-zod";
import type { Response } from "express";
import { ZodError } from "zod";
import { getRequestContext } from "../context/request-context";

const TITLES: Record<number, string> = {
  400: "Bad Request",
  401: "Unauthorized",
  403: "Forbidden",
  404: "Not Found",
  405: "Method Not Allowed",
  409: "Conflict",
  413: "Payload Too Large",
  415: "Unsupported Media Type",
  422: "Unprocessable Entity",
  429: "Too Many Requests",
  500: "Internal Server Error",
  503: "Service Unavailable",
};

function issueErrors(error: unknown): Record<string, string[]> {
  const errors: Record<string, string[]> = {};
  let issues: { path?: PropertyKey[]; message?: string }[] = [];
  if (error instanceof ZodError) {
    issues = error.issues;
  } else if (error && typeof error === "object" && "issues" in error) {
    issues = (error as { issues: { path?: PropertyKey[]; message?: string }[] }).issues;
  }
  for (const issue of issues) {
    const rawPath = issue.path ?? [];
    const path = rawPath.length
      ? rawPath.map((segment) => (typeof segment === "symbol" ? String(segment) : String(segment))).join(".")
      : "_root";
    const message = issue.message ?? "Invalid value";
    (errors[path] ??= []).push(message);
  }
  return errors;
}

@Catch()
export class ProblemDetailsFilter implements ExceptionFilter {
  private readonly logger = new Logger(ProblemDetailsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<{ method: string; originalUrl?: string; url: string }>();
    const requestId = getRequestContext()?.requestId ?? (res.getHeader("x-request-id") as string | undefined);

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let code = "INTERNAL_ERROR";
    let detail = "An unexpected error occurred";
    let errors: Record<string, string[]> | undefined;

    const rawMessage = exception instanceof Error ? exception.message : "";
    if (rawMessage.includes("leave_requests_no_overlap")) {
      status = HttpStatus.CONFLICT;
      code = "LEAVE_OVERLAP";
      detail = "You already have a pending or approved leave request overlapping these dates";
    } else if (rawMessage.includes("attendance_sessions_one_active_per_employee")) {
      status = HttpStatus.CONFLICT;
      code = "ACTIVE_ATTENDANCE_EXISTS";
      detail = "An active attendance session already exists for this employee";
    } else if (rawMessage.includes("payroll_runs_one_active_per_period")) {
      status = HttpStatus.CONFLICT;
      code = "PAYROLL_RUN_EXISTS";
      detail = "An active payroll run already exists for this period";
    } else if (rawMessage.includes("employee_salary_no_overlap")) {
      status = HttpStatus.CONFLICT;
      code = "SALARY_ASSIGNMENT_OVERLAP";
      detail = "An active salary assignment already covers these effective dates";
    } else if (exception instanceof ZodValidationException) {
      status = HttpStatus.BAD_REQUEST;
      code = "VALIDATION_ERROR";
      detail = "Request validation failed";
      errors = issueErrors(exception.getZodError());
    } else if (exception instanceof ZodError) {
      status = HttpStatus.BAD_REQUEST;
      code = "VALIDATION_ERROR";
      detail = "Request validation failed";
      errors = issueErrors(exception);
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      const message = exception.message;
      if (message.includes("leave_requests_no_overlap")) {
        status = HttpStatus.CONFLICT;
        code = "LEAVE_OVERLAP";
        detail = "You already have a pending or approved leave request overlapping these dates";
      } else if (message.includes("attendance_sessions_one_active_per_employee")) {
        status = HttpStatus.CONFLICT;
        code = "ACTIVE_ATTENDANCE_EXISTS";
        detail = "An active attendance session already exists for this employee";
      } else if (message.includes("payroll_runs_one_active_per_period")) {
        status = HttpStatus.CONFLICT;
        code = "PAYROLL_RUN_EXISTS";
        detail = "An active payroll run already exists for this period";
      } else if (message.includes("employee_salary_no_overlap")) {
        status = HttpStatus.CONFLICT;
        code = "SALARY_ASSIGNMENT_OVERLAP";
        detail = "An active salary assignment already covers these effective dates";
      } else if (exception.code === "P2002") {
        status = HttpStatus.CONFLICT;
        code = "UNIQUE_VIOLATION";
        detail = "A record with these unique values already exists";
      } else if (exception.code === "P2025") {
        status = HttpStatus.NOT_FOUND;
        code = "NOT_FOUND";
        detail = "The requested record was not found";
      } else if (exception.code === "P2003") {
        status = HttpStatus.CONFLICT;
        code = "FOREIGN_KEY_VIOLATION";
        detail = "The operation references a record that does not exist or is in use";
      } else if (exception.code === "P2028" || exception.code === "P2034") {
        status = HttpStatus.CONFLICT;
        code = "TRANSACTION_CONFLICT";
        detail = "The operation conflicted with another transaction; please retry";
      } else if (exception.code === "P2010") {
        this.logger.warn(`Raw query failed requestId=${requestId ?? "unknown"}: ${exception.message}`);
        status = HttpStatus.BAD_REQUEST;
        code = "DATABASE_ERROR";
        detail = "The database rejected the request";
      } else {
        status = HttpStatus.INTERNAL_SERVER_ERROR;
        code = "DATABASE_ERROR";
        detail = "Database operation failed";
      }
    } else if (exception instanceof Prisma.PrismaClientValidationError) {
      status = HttpStatus.BAD_REQUEST;
      code = "INVALID_QUERY";
      detail = "Invalid database query";
    } else if (exception instanceof Prisma.PrismaClientInitializationError) {
      status = HttpStatus.SERVICE_UNAVAILABLE;
      code = "DATABASE_UNAVAILABLE";
      detail = "Database is unavailable";
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === "string") {
        detail = body;
        code = status === 429 ? "RATE_LIMITED" : `HTTP_${status}`;
      } else if (body && typeof body === "object") {
        const obj = body as Record<string, unknown>;
        code =
          typeof obj.code === "string"
            ? obj.code
            : status === 429
              ? "RATE_LIMITED"
              : `HTTP_${status}`;
        if (typeof obj.detail === "string") detail = obj.detail;
        else if (typeof obj.message === "string") detail = obj.message;
        else if (Array.isArray(obj.message)) detail = obj.message.map(String).join("; ");
        else detail = TITLES[status] ?? "Request failed";
        if (obj.errors && typeof obj.errors === "object") {
          errors = obj.errors as Record<string, string[]>;
        }
      }
    } else {
      this.logger.error(
        `Unhandled error requestId=${requestId ?? "unknown"} ${req.method} ${req.originalUrl ?? req.url}: ${
          exception instanceof Error ? exception.stack ?? exception.message : String(exception)
        }`,
      );
    }

    if (status >= 500 && !(exception instanceof Prisma.PrismaClientKnownRequestError)) {
      // avoid leaking internals; an explicit HttpException 5xx keeps its message only in logs
      if (!(exception instanceof HttpException)) detail = "An unexpected error occurred";
    }

    const problem: Record<string, unknown> = {
      type: `https://hrms.local/problems/${code.toLowerCase().replace(/_/g, "-")}`,
      title: TITLES[status] ?? "Error",
      status,
      detail,
      instance: req.originalUrl ?? req.url,
      code,
    };
    if (errors && Object.keys(errors).length > 0) problem.errors = errors;
    if (requestId) problem.requestId = requestId;

    res.status(status).type("application/problem+json").send(problem);
  }
}
