import { HttpException, HttpStatus } from "@nestjs/common";

export interface ErrorPayload {
  code: string;
  message: string;
  errors?: Record<string, string[]>;
}

export function apiError(status: number, code: string, message: string, errors?: Record<string, string[]>): HttpException {
  return new HttpException({ code, message, errors } satisfies ErrorPayload, status);
}

export const badRequest = (code: string, message: string, errors?: Record<string, string[]>) =>
  apiError(HttpStatus.BAD_REQUEST, code, message, errors);
export const unauthorized = (code: string, message = "Authentication required") =>
  apiError(HttpStatus.UNAUTHORIZED, code, message);
export const forbidden = (code: string, message = "You do not have permission to perform this action") =>
  apiError(HttpStatus.FORBIDDEN, code, message);
export const notFound = (code = "NOT_FOUND", message = "Resource not found") =>
  apiError(HttpStatus.NOT_FOUND, code, message);
export const conflict = (code: string, message: string) => apiError(HttpStatus.CONFLICT, code, message);
export const tooManyRequests = (code = "RATE_LIMITED", message = "Too many requests") => {
  const error = apiError(HttpStatus.TOO_MANY_REQUESTS, code, message);
  return error;
};
export const unprocessable = (code: string, message: string, errors?: Record<string, string[]>) =>
  apiError(HttpStatus.UNPROCESSABLE_ENTITY, code, message, errors);
