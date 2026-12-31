export const APP_NAME = "HRMS";
export const API_PREFIX = "api/v1";
export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;
export const ACCESS_TOKEN_TTL_SECONDS = 900;
export const REFRESH_TOKEN_TTL_DAYS = 7;
export const AUTH_MAX_FAILED_LOGIN_ATTEMPTS = 5;
export const AUTH_LOCKOUT_MINUTES = 15;
export const MFA_ISSUER = "HRMS";
export const MFA_ENROLLMENT_TTL_MINUTES = 10;
export const MFA_TOKEN_TTL_SECONDS = 300;
export const MFA_TOTP_STEP_SECONDS = 30;
export const MFA_TOTP_DIGITS = 6;
export const MFA_TOTP_WINDOW = 1;
export const MFA_RECOVERY_CODE_COUNT = 8;
export const REFRESH_COOKIE_NAME = "hrms_refresh";
export const CSRF_COOKIE_NAME = "hrms_csrf";
export const CSRF_HEADER_NAME = "x-csrf-token";
export const IDEMPOTENCY_HEADER = "idempotency-key";
export const QUEUES = {
  EMAIL: "email",
  NOTIFICATIONS: "notifications",
  OUTBOX: "outbox",
  PAYROLL: "payroll",
  REPORTS: "reports",
  MAINTENANCE: "maintenance",
} as const;
export const DEFAULT_TIMEZONE = "UTC";
export const DEFAULT_CURRENCY = "USD";
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const MALWARE_SCANNER_MODES = ["builtin", "clamav", "disabled"] as const;
export type MalwareScannerMode = (typeof MALWARE_SCANNER_MODES)[number];
export const DEFAULT_MALWARE_SCANNER: MalwareScannerMode = "builtin";
export const CLAMAV_DEFAULT_HOST = "127.0.0.1";
export const CLAMAV_DEFAULT_PORT = 3310;
export const CLAMAV_DEFAULT_TIMEOUT_MS = 5000;
export const MALWARE_SCAN_FAIL_CLOSED = true;
export const MALWARE_SCAN_DETAIL_MAX_LENGTH = 500;
export const ALLOWED_DOCUMENT_MIME_TYPES = [
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
  "text/plain",
  "text/csv",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
] as const;
