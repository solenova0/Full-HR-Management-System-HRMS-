import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import type { NextFunction, Request, Response } from "express";

export interface RequestContext {
  requestId: string;
  request: Request;
}

const storage = new AsyncLocalStorage<RequestContext>();

export function requestContextMiddleware(req: Request, res: Response, next: NextFunction): void {
  const header = req.header("x-request-id");
  const requestId = header && /^[A-Za-z0-9._-]{1,80}$/.test(header) ? header : randomUUID();
  res.setHeader("x-request-id", requestId);
  storage.run({ requestId, request: req }, () => next());
}

export function getRequestContext(): RequestContext | undefined {
  return storage.getStore();
}

export function currentRequest(): Request | undefined {
  return storage.getStore()?.request;
}
