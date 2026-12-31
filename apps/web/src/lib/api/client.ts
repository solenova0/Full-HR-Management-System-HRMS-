import type { DataScope } from "@hrms/contracts";

export const API_PREFIX = process.env.NEXT_PUBLIC_API_URL ?? "/api/v1";
const CSRF_COOKIE = "hrms_csrf";

export interface PageMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface Paginated<T> {
  data: T[];
  meta: PageMeta;
}

export interface ApiErrorPayload {
  type?: string;
  title?: string;
  status?: number;
  detail?: string;
  code?: string;
  errors?: Record<string, string[]>;
  requestId?: string;
}

export class ApiError extends Error {
  status: number;
  code?: string;
  fieldErrors: Record<string, string[]>;
  requestId?: string;

  constructor(status: number, payload: ApiErrorPayload | null, fallbackMessage: string) {
    super(payload?.detail || payload?.title || fallbackMessage);
    this.name = "ApiError";
    this.status = status;
    this.code = payload?.code;
    this.fieldErrors = payload?.errors ?? {};
    this.requestId = payload?.requestId;
  }
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return "Something went wrong. Please try again.";
}

export function fieldErrors(error: unknown): Record<string, string> {
  if (error instanceof ApiError) {
    const out: Record<string, string> = {};
    for (const [key, messages] of Object.entries(error.fieldErrors)) {
      if (messages.length > 0) out[key] = messages[0];
    }
    return out;
  }
  return {};
}

let accessToken: string | null = null;
let refreshPromise: Promise<boolean> | null = null;

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

export function getAccessToken(): string | null {
  return accessToken;
}

export function readCsrfCookie(): string | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie
    .split("; ")
    .find((part) => part.startsWith(`${CSRF_COOKIE}=`));
  if (!match) return null;
  const value = decodeURIComponent(match.slice(CSRF_COOKIE.length + 1));
  return value || null;
}

function buildQuery(params?: Record<string, unknown>): string {
  if (!params) return "";
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    if (Array.isArray(value)) {
      for (const item of value) {
        if (item !== undefined && item !== null && item !== "") search.append(key, String(item));
      }
    } else {
      search.append(key, String(value));
    }
  }
  const query = search.toString();
  return query ? `?${query}` : "";
}

function notifyExpired(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("hrms:session-expired"));
  }
}

export interface RefreshResult {
  accessToken: string;
  expiresIn: number;
  sessionExpiresAt?: string;
  context: AuthUserContext;
  employee?: EmployeeLite | null;
  csrfToken?: string | null;
}

let lastRefreshResult: RefreshResult | null = null;

export async function refreshSessionPayload(): Promise<RefreshResult | null> {
  if (refreshPromise) {
    const ok = await refreshPromise;
    return ok ? lastRefreshResult : null;
  }
  refreshPromise = (async () => {
    const csrf = readCsrfCookie();
    if (!csrf) return false;
    try {
      const res = await fetch(`${API_PREFIX}/auth/refresh`, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          "X-CSRF-Token": csrf,
        },
        body: "{}",
      });
      if (!res.ok) {
        accessToken = null;
        lastRefreshResult = null;
        return false;
      }
      const payload = (await res.json()) as { data?: RefreshResult };
      if (!payload.data?.accessToken) return false;
      accessToken = payload.data.accessToken;
      lastRefreshResult = payload.data;
      return true;
    } catch {
      return false;
    } finally {
      refreshPromise = null;
    }
  })();
  const ok = await refreshPromise;
  return ok ? lastRefreshResult : null;
}

export async function refreshAccessToken(): Promise<boolean> {
  const result = await refreshSessionPayload();
  return Boolean(result);
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  formData?: FormData;
  signal?: AbortSignal;
  retry?: boolean;
  raw?: boolean;
  headers?: Record<string, string>;
}

async function request<T>(path: string, options: RequestOptions = {}, params?: Record<string, unknown>): Promise<T> {
  const url = `${API_PREFIX}${path}${buildQuery(params)}`;
  const isForm = Boolean(options.formData);
  const headers: Record<string, string> = { ...(options.headers ?? {}) };
  if (!isForm && options.body !== undefined) headers["Content-Type"] = "application/json";
  const method = (options.method ?? "GET").toUpperCase();
  if (method !== "GET" && method !== "HEAD") {
    const csrf = readCsrfCookie();
    if (csrf && !headers["X-CSRF-Token"]) headers["X-CSRF-Token"] = csrf;
  }
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

  let res: Response;
  try {
    res = await fetch(url, {
      method: options.method ?? "GET",
      credentials: "include",
      headers,
      body: isForm ? options.formData : options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: options.signal,
    });
  } catch (error) {
    if ((error as Error).name === "AbortError") throw error;
    throw new ApiError(0, { detail: "Network error. Check your connection and try again." }, "Network error");
  }

  if (res.status === 401 && options.retry !== false && !path.startsWith("/auth/")) {
    const refreshed = await refreshAccessToken();
    if (refreshed) {
      return request<T>(path, { ...options, retry: false }, params);
    }
    notifyExpired();
  }

  if (options.raw) {
    if (!res.ok) {
      let payload: ApiErrorPayload | null = null;
      try {
        payload = (await res.json()) as ApiErrorPayload;
      } catch {
        payload = null;
      }
      throw new ApiError(res.status, payload, `Request failed with status ${res.status}`);
    }
    return (await res.blob()) as unknown as T;
  }

  if (res.status === 204) return undefined as T;

  const contentType = res.headers.get("content-type") ?? "";
  if (!res.ok) {
    let payload: ApiErrorPayload | null = null;
    if (contentType.includes("json")) {
      try {
        payload = (await res.json()) as ApiErrorPayload;
      } catch {
        payload = null;
      }
    } else {
      const text = await res.text().catch(() => "");
      payload = text ? { detail: text } : null;
    }
    throw new ApiError(res.status, payload, `Request failed with status ${res.status}`);
  }

  if (contentType.includes("json")) {
    return (await res.json()) as T;
  }
  return (await res.text()) as unknown as T;
}

export const api = {
  request,
  get: <T>(path: string, params?: Record<string, unknown>, signal?: AbortSignal) =>
    request<T>(path, { method: "GET", signal }, params),
  post: <T>(path: string, body?: unknown) => request<T>(path, { method: "POST", body: body ?? {} }),
  put: <T>(path: string, body?: unknown) => request<T>(path, { method: "PUT", body: body ?? {} }),
  patch: <T>(path: string, body?: unknown) => request<T>(path, { method: "PATCH", body: body ?? {} }),
  delete: <T>(path: string) => request<T>(path, { method: "DELETE" }),
  list: <T>(path: string, params?: Record<string, unknown>) =>
    request<Paginated<T>>(path, { method: "GET" }, params),
  one: async <T>(path: string, params?: Record<string, unknown>): Promise<T> => {
    const res = await request<{ data: T }>(path, { method: "GET" }, params);
    return res.data;
  },
  upload: async <T>(path: string, formData: FormData): Promise<T> => {
    const res = await request<{ data: T }>(path, { method: "POST", formData });
    return res.data;
  },
  blob: (path: string, params?: Record<string, unknown>) => request<Blob>(path, { method: "GET", raw: true }, params),
};

export async function downloadFile(path: string, fileName: string, params?: Record<string, unknown>): Promise<void> {
  const blob = await api.blob(path, params);
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export interface AuthUserContext {
  user: {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
    phone: string | null;
    emailVerified: boolean;
    mfaEnabled?: boolean;
    locale: string;
  };
  tenant: {
    id: string;
    name: string;
    slug: string;
    timezone: string;
    currency: string;
    locale: string;
    status: string;
  };
  membership: { id: string; status: string; employeeId: string | null };
  roles: { id: string; slug: string; name: string; dataScope: DataScope }[];
  permissions: string[];
}

export interface EmployeeLite {
  id: string;
  employeeNumber: string;
  firstName: string;
  lastName: string;
  email?: string | null;
}

export interface SessionPayload extends AuthUserContext {
  employee?: EmployeeLite | null;
  employeeId?: string | null;
}
