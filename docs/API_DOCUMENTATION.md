# API Documentation

**Base URL:** `http://localhost:4000/api/v1` (local development)
**OpenAPI UI:** `GET /api/docs` (enabled when `NODE_ENV !== "production"` or `SWAGGER_ENABLED=true`)
**Health probes:** `GET /health`, `GET /health/live`, `GET /health/ready` and their `/api/v1/health*` equivalents
**Metrics:** `GET /metrics` (outside `/api/v1`, opt-in bearer token; see [Health and metrics](#health-and-metrics))

All request and response bodies are JSON unless noted. Validation is performed with
shared Zod schemas from `packages/contracts`; unknown fields are rejected.

## Authentication

- Access tokens are short-lived JWTs returned in the login/register/refresh
  response body as `accessToken` and sent as `Authorization: Bearer <token>`.
- Refresh and CSRF tokens are delivered as cookies:
  - `hrms_refresh` — `HttpOnly`, `SameSite=Lax`, path `/api/v1/auth`
  - `hrms_csrf` — readable by JavaScript, `SameSite=Lax`, path `/`
- `POST /auth/refresh` and `POST /auth/logout` require both the refresh cookie
  and the `X-CSRF-Token` header matching the `hrms_csrf` cookie.
- Login with an email that belongs to multiple tenants returns
  `{ requiresTenantSelection: true, tenantSelectionToken, tenants }`; complete
  sign-in with `POST /auth/select-tenant`. Email verification is checked before
  returning a tenant-selection token and again when completing sign-in.
- Unverified accounts with valid credentials receive `403 EMAIL_NOT_VERIFIED`;
  call `POST /auth/resend-verification` (or use the login UI action) to invalidate
  prior unused verification tokens and send a fresh link.
- Failed password attempts are counted per account. The default threshold is 5
  attempts and lockout duration 15 minutes (`AUTH_MAX_FAILED_LOGIN_ATTEMPTS` and
  `AUTH_LOCKOUT_MINUTES`). Locked accounts receive `429 ACCOUNT_LOCKED`;
  successful login, email verification, and password reset clear failed-attempt
  and lockout state. Successful login clears prior failed attempts.
- Accounts with MFA enabled receive `{ requiresMfa: true, mfaToken, expiresIn }`
  from `POST /auth/login` instead of a session; complete sign-in with
  `POST /auth/mfa/verify` using the short-lived `mfaToken` and either a 6-digit
  TOTP code or a one-time recovery code. Invalid codes return
  `401 INVALID_MFA_CODE` and count toward the account lockout threshold.
  Successful verification returns a session or the multi-tenant selection
  response. Reused TOTP steps are rejected (`MFA_CODE_REUSED` on authenticated
  re-verification). MFA secrets are stored AES-256-GCM encrypted and recovery
  codes are stored hashed.
- Access tokens are never persisted in browser storage; the web client keeps them
  in memory and refreshes with `credentials: "include"`.

### Auth endpoints

| Method | Path | Auth | Description |
|---|---|---|---|
| POST | `/auth/register` | Public | Create tenant, owner user/membership/employee, default roles/settings/trial subscription |
| POST | `/auth/login` | Public | Email/password login; sets refresh + CSRF cookies or returns an MFA/tenant-selection challenge |
| POST | `/auth/mfa/verify` | Public + MFA token | Verify a TOTP or recovery code and complete sign-in |
| POST | `/auth/select-tenant` | Public | Complete multi-tenant login using `tenantSelectionToken` |
| POST | `/auth/refresh` | Refresh cookie + CSRF | Rotate refresh token and issue new access token |
| POST | `/auth/logout` | Refresh cookie + CSRF | Revoke current session and clear cookies |
| GET | `/auth/me` | Bearer | Current user, tenant, roles, permissions, employee link |
| PATCH | `/auth/me` | Bearer | Update own profile (`firstName`, `lastName`, `phone`, `locale`) |
| POST | `/auth/change-password` | Bearer | Change password and revoke other sessions |
| GET | `/auth/sessions` | Bearer | List active sessions for the current user with `current` marker |
| DELETE | `/auth/sessions/:id` | Bearer | Revoke one other active session (current session returns 400 `CANNOT_REVOKE_CURRENT_SESSION`; unknown/inactive 404 `SESSION_NOT_FOUND`) |
| DELETE | `/auth/sessions` | Bearer | Revoke all other active sessions and their refresh tokens; returns `{ revoked }` |
| GET | `/auth/mfa/status` | Bearer | Current MFA enabled/pending status, tenant requirement flag, and remaining recovery codes |
| POST | `/auth/mfa/enroll` | Bearer | Generate and store an encrypted pending TOTP secret; returns `secret`, `otpauthUrl`, `expiresAt` |
| POST | `/auth/mfa/confirm` | Bearer | Confirm a 6-digit TOTP code; enables MFA and returns one-time recovery codes |
| POST | `/auth/mfa/disable` | Bearer | Disable MFA after verifying current password plus TOTP/recovery code |
| POST | `/auth/mfa/recovery-codes/regenerate` | Bearer | Replace recovery codes after verifying current password plus TOTP/recovery code |
| POST | `/auth/verify-email` | Public | Consume single-use email verification token; clears lockout state |
| POST | `/auth/resend-verification` | Public | Invalidate prior unused verification tokens and send a fresh link (generic response; dev token omitted in production) |
| POST | `/auth/forgot-password` | Public | Request password reset (generic response) |
| POST | `/auth/reset-password` | Public | Reset password with single-use token; revokes sessions |

Registration and login accept `email`, `password` (minimum 12 characters), and
for registration `companyName`, `slug`, `firstName`, `lastName`.

## Response conventions

Single resource: `{ "data": { ... } }`
Paginated list: `{ "data": [ ... ], "meta": { "page": 1, "pageSize": 20, "total": 42, "totalPages": 3 } }`
List endpoints accept `page` (1-based), `pageSize` (1–100), and where applicable
`search`, `status`, and resource filters.

Errors use RFC 7807 `application/problem+json` with a stable `code`:

```json
{
  "type": "https://hrms.local/problems/validation-error",
  "title": "Bad Request",
  "status": 400,
  "detail": "Request validation failed",
  "instance": "/api/v1/employees",
  "code": "VALIDATION_ERROR",
  "requestId": "...",
  "errors": { "email": ["Invalid email address"] }
}
```

Common status codes: `400` validation, `401` unauthenticated/expired token or
invalid credentials, `403` missing permission, data-scope denial,
separation-of-duties violation, or `EMAIL_NOT_VERIFIED` at login, `404` not
found or cross-tenant object, `409` uniqueness/overlap/state conflict, `429`
rate limited or `ACCOUNT_LOCKED`, `500` unexpected error without stack trace
leakage.

## Access, roles, and invitations

| Method | Path | Permission | Description |
|---|---|---|---|
| POST | `/invitations/accept` | Public | Accept invitation, create/link user and membership, issue session |
| GET/POST | `/invitations` | `invitation:manage` | List or create invitations |
| DELETE | `/invitations/:id` | `invitation:manage` | Revoke a pending invitation |
| GET | `/members` | `user:manage` | List workspace members |
| PATCH | `/members/:id` | `user:manage` | Update member roles or status |
| GET | `/roles` | Bearer | List system and custom roles |
| POST | `/roles` | `role:manage` | Create custom role with permissions and data scope |
| PATCH | `/roles/:id` | `role:manage` | Update custom role |
| DELETE | `/roles/:id` | `role:manage` | Delete unused custom role |
| GET | `/permissions` | Bearer | List permission catalog |

System roles: `owner`, `admin`, `hr_manager`, `payroll_officer`, `recruiter`,
`manager`, `employee`. Role permissions and data scopes are defined in
`packages/contracts/src/rbac.ts` and enforced by `JwtAuthGuard`,
`PermissionGuard`, and service-level scope checks.

## Organization

| Method | Path | Permission |
|---|---|---|
| GET/POST | `/organization/locations` | `organization:read` / `organization:manage` |
| PATCH/DELETE | `/organization/locations/:id` | `organization:manage` |
| GET/POST | `/organization/departments` | `organization:read` / `organization:manage` |
| PATCH/DELETE | `/organization/departments/:id` | `organization:manage` |
| GET/POST | `/organization/positions` | `organization:read` / `organization:manage` |
| PATCH/DELETE | `/organization/positions/:id` | `organization:manage` |
| GET | `/organization/schedules` | `schedule:read` |
| POST/PATCH/DELETE | `/organization/schedules(/:id)` | `schedule:manage` |
| GET/POST | `/organization/holidays` | `organization:read` / `organization:manage` |
| PATCH/DELETE | `/organization/holidays/:id` | `organization:manage` |

Department creation/update supports hierarchy and cycle prevention. Work
schedules include weekly `days` with start/end times and break minutes.

## Employees

| Method | Path | Permission | Description |
|---|---|---|---|
| GET | `/employees/me` | Bearer | Own employee profile |
| GET | `/employees` | `employee:read` | List with search/filters and data scope |
| POST | `/employees` | `employee:create` | Create employee with generated employee number |
| GET | `/employees/:id` | `employee:read` | Employee profile |
| PATCH | `/employees/:id` | `employee:update` | Update profile |
| DELETE | `/employees/:id` | `employee:archive` | Soft-delete/archive |
| POST | `/employees/:id/terminate` | `employee:archive` | Terminate employee with reason/date |
| POST | `/employees/:id/change-employment` | `employee:update` | Transfer/promotion/status change with history |
| POST | `/employees/:id/emergency-contacts` | `employee:update` | Add emergency contact |
| DELETE | `/employees/:id/emergency-contacts/:contactId` | `employee:update` | Remove emergency contact |
| GET | `/employees/:id/bank-accounts` | `employee:read` | List masked bank accounts |
| POST | `/employees/:id/bank-accounts` | `employee:update` | Add encrypted bank account |
| DELETE | `/employees/:id/bank-accounts/:accountId` | `employee:update` | Remove bank account |

Sensitive fields (national ID, bank account number, salary) are encrypted at
rest and projected/masked unless the caller has the required permission/scope.

## Attendance

| Method | Path | Permission | Description |
|---|---|---|---|
| POST | `/attendance/check-in` | Bearer (self, or `attendance:manage`) | Start session; one active session per employee |
| POST | `/attendance/check-out` | Bearer (self, or `attendance:manage`) | Close active session, compute worked/overtime minutes |
| GET | `/attendance` | Scoped | List attendance sessions |
| GET | `/attendance/today` | Scoped | Today's session state |
| GET | `/attendance/summaries` | Scoped | Daily summaries |
| POST | `/attendance/adjustments` | Scoped request | Request attendance adjustment |
| GET | `/attendance/adjustments` | Scoped | List adjustments |
| POST | `/attendance/adjustments/:id/decision` | `attendance:approve` | Approve/reject adjustment |

## Leave

| Method | Path | Permission | Description |
|---|---|---|---|
| GET | `/leave/types` | Bearer | List leave types |
| POST/PATCH/DELETE | `/leave/types(/:id)` | `leave:manage` | Manage leave types |
| GET/POST/PATCH/DELETE | `/leave/policies(/:id)` | `leave:manage` | Versioned leave policies |
| GET | `/leave/balances` | `leave:manage` (or self-scoped) | Balances |
| POST | `/leave/requests` | `leave:request` | Submit leave request (materialized working days, overlap check) |
| GET | `/leave/requests`, `/leave/requests/:id` | Scoped | Request history/detail |
| POST | `/leave/requests/:id/decision` | `leave:approve` | Approve/reject with transactional balance update and ledger |
| POST | `/leave/requests/:id/cancel` | Scoped | Cancel pending/approved request and reverse balance |

## Payroll

| Method | Path | Permission | Description |
|---|---|---|---|
| GET | `/payroll/rules` | `payroll:read_all` | Active versioned rules (currency, rounding, proration, overtime, tax policy, final-settlement policy) |
| PUT | `/payroll/rules` | `payroll:manage` | Create new rule version (including `finalSettlement` policy: leave encashment/gratuity switches, days per year, eligibility months) |
| GET/POST/PATCH/DELETE | `/payroll/components(/:id)` | `payroll:read_all` / `payroll:manage` | Salary components |
| GET/POST/PATCH/DELETE | `/payroll/structures(/:id)` | `payroll:read_all` / `payroll:manage` | Salary structures |
| GET | `/payroll/assignments` | `payroll:read_self` / scoped | Salary assignments |
| POST/PATCH/DELETE | `/payroll/assignments(/:id)` | `payroll:manage` | Manage assignments |
| GET/POST | `/payroll/periods` | `payroll:read_all` / `payroll:manage` | Periods |
| POST | `/payroll/periods/:id/close` | `payroll:manage` | Close period |
| GET/POST | `/payroll/runs` | `payroll:read_all` / `payroll:manage` | Payroll runs |
| GET | `/payroll/runs/:id` | `payroll:read_all` | Run detail |
| POST | `/payroll/runs/:id/calculate` | `payroll:manage` | Calculate using Decimal arithmetic and snapshot inputs |
| POST | `/payroll/runs/:id/submit` | `payroll:manage` | Submit for approval |
| POST | `/payroll/runs/:id/approve` | `payroll:approve` | Approve; preparer cannot approve own run (`SEPARATION_OF_DUTIES`) |
| POST | `/payroll/runs/:id/finalize` | `payroll:finalize` | Finalize and issue payslips |
| POST | `/payroll/runs/:id/cancel` | `payroll:manage` | Cancel non-finalized run |
| GET/POST | `/payroll/runs/:id/adjustments` | `payroll:read_all` / `payroll:manage` | Adjustments (optional `componentId`, `description`, `amount`, `kind`, `reason`) |
| DELETE | `/payroll/runs/:id/adjustments/:adjustmentId` | `payroll:manage` | Remove adjustment |
| GET | `/payroll/payslips`, `/payroll/payslips/:id` | `payroll:read_self` | Payslips with self/team/tenant scope |
| GET | `/payroll/payslips/:id/pdf` | `payroll:read_self` | Download an issued payslip as a PDF document (`application/pdf`, private no-store) |

Run state transitions: `DRAFT → CALCULATED → PENDING_APPROVAL → APPROVED → FINALIZED`,
with `CANCELLED` for non-finalized runs.

## Recruitment

Requisitions, candidates, applications, interviews, offers:
`GET/POST/PATCH/DELETE /recruitment/requisitions(/:id)`,
`.../candidates(/:id)`, `GET/POST /recruitment/applications`,
`PATCH /recruitment/applications/:id/stage`, `GET/POST /recruitment/interviews`,
`POST /recruitment/interviews/:id/feedback`, `GET/POST /recruitment/offers`,
`POST /recruitment/offers/:id/send`, `POST /recruitment/offers/:id/decision`,
`POST /recruitment/offers/:id/hire` (permission `recruitment:hire`).
Hiring an accepted offer creates an employee record and employment history and
automatically provisions an onboarding instance from the default template when
one exists. Direct `POST /employees` creation uses the same onboarding
provisioning helper.

## Onboarding and offboarding

| Method | Path | Permission |
|---|---|---|
| GET | `/onboarding/templates` | `onboarding:read` |
| POST/PATCH/DELETE | `/onboarding/templates(/:id)` | `onboarding:manage` |
| GET | `/onboarding/templates/:id` | `onboarding:read` |
| GET | `/onboarding/instances`, `/onboarding/instances/:id` | `onboarding:read` |
| POST | `/onboarding/instances` | `onboarding:manage` |
| PATCH | `/onboarding/instances/:id/tasks/:taskId` | `onboarding:read` (self task) / manage |
| GET/POST | `/offboarding/instances` | `onboarding:read` / `onboarding:manage` |
| GET | `/offboarding/instances/:id` | `onboarding:read` |
| PATCH | `/offboarding/instances/:id/tasks/:taskId` | `onboarding:read` (self task) / manage |
| PUT | `/offboarding/instances/:id/exit-interview` | `onboarding:manage` |
| GET | `/offboarding/instances/:id/final-settlement` | `payroll:read_all` |
| POST | `/offboarding/instances/:id/final-settlement` | `payroll:manage` |
| DELETE | `/offboarding/instances/:id/final-settlement/adjustments/:adjustmentId` | `payroll:manage` |

Recording an exit interview is an idempotent upsert keyed by offboarding
instance. It accepts `interviewDate` (`YYYY-MM-DD`), `responses` (JSON object of
up to 50 string/number/boolean values), optional `overallFeedback`, and
optional `rehireEligible`. Cancelled offboarding instances return `409
OFFBOARDING_CANCELLED`; the response returns the offboarding detail with
`exitInterview.conductedBy`. List responses include an `exitInterview` summary
(`offboardingId`, `interviewDate`, `rehireEligible`) or `null`.

Final settlement exposes a statutory estimate plus manual payroll adjustments
linked to an offboarding instance. `GET` returns `{ offboardingId, employeeId,
currency, finalSettlement, eligibleRuns, adjustments }`. `finalSettlement` is
computed from the employee's active salary, service length, current-year leave
balances (excluding unpaid leave types and negative balances), and the active
payroll rules `finalSettlement` policy; it contains `baseSalary`,
`completedMonths`, `completedYears`, `leaveBalanceYear`, `eligibleLeaveDays`,
`dailyRate`, `leaveEncashment`, `gratuity` (`enabled`/`eligible`/`amount`), and
`total` with 2-decimal money strings. Eligible runs are editable (`DRAFT`,
`CALCULATED`, `FAILED`) runs for `OPEN` periods where the employee was employed
and had an active overlapping salary assignment. `POST` accepts `{ payrollRunId,
componentId?, description, amount, kind: "ADDITION"|"DEDUCTION", reason }` and
creates a `payroll_adjustments` row with `offboardingId`; `DELETE` removes a
linked adjustment from a non-locked run. Create/delete reset `CALCULATED`/`FAILED`
runs to `DRAFT` and audit `payroll_adjustment.created`/`.deleted` with
`offboardingId`. Rejections: `400 INVALID_PERIOD`/`INVALID_EMPLOYEE`,
`404 OFFBOARDING_NOT_FOUND`/`PAYROLL_ADJUSTMENT_NOT_FOUND`, `409
OFFBOARDING_CANCELLED`, `409 PAYROLL_PERIOD_CLOSED`, `409
EMPLOYEE_NOT_ELIGIBLE_FOR_PAYROLL_RUN`, and `409 PAYROLL_RUN_LOCKED`.
`payroll_officer` also holds `onboarding:read` to view the offboarding checklist
without granting `hr_manager` payroll access. The estimate is advisory and
configurable; formulas still require validation against the authoritative SRS
(KI-010 residual note).

## Performance and training

- `/performance/cycles(/:id)`, `/performance/goals(/:id)`,
  `/performance/reviews(/:id)` — read/create/update/delete per
  `performance:read_self` / `performance:manage`; employees may update progress
  on their own goals and submit their own reviews.
- `/training/courses(/:id)`, `/training/sessions(/:id)`,
  `/training/enrollments(/:id)`, `POST /training/enrollments`,
  `POST /training/enrollments/:id/complete`, `/training/certificates(/:id)` — read
  requires `training:read`, management requires `training:manage`. Completion
  issues a certificate.

## Documents

| Method | Path | Permission | Description |
|---|---|---|---|
| GET | `/documents` | `document:read` | List/search documents visible in caller scope |
| POST | `/documents` | `document:manage` | Multipart upload (`file` plus metadata) |
| GET/PATCH/DELETE | `/documents/:id` | `document:read` / `document:manage` | Metadata, update, soft delete |
| GET | `/documents/:id/download` | `document:read` | Stream file (S3 or local driver); logs access |
| GET | `/documents/:id/access-logs` | `document:manage` | Access audit trail |

Upload limits: `MAX_UPLOAD_BYTES` (default 10 MiB), allowed MIME types,
magic-byte inspection, randomized storage keys, and synchronous malware
scanning (`MALWARE_SCANNER=builtin` default, `clamav`, or `disabled`).

Scan outcomes:

- Clean: `status=ACTIVE`, `scanStatus=CLEAN`, `scannedAt` set, object stored
  under the normal tenant/document key, audit `document.uploaded`.
- Infected: object stored under `${tenantId}/quarantine/${docId}/...`,
  `status=QUARANTINED`, `scanStatus=INFECTED`, `scanDetail` records the threat;
  audit `document.quarantined`. Downloads return `403 DOCUMENT_QUARANTINED` and
  are not access-logged.
- Scanner failure: with `MALWARE_SCAN_FAIL_CLOSED=true` (default) upload returns
  `422 MALWARE_SCAN_FAILED` and nothing is stored; with fail-open the document is
  stored as `ACTIVE` with `scanStatus=FAILED` and detail.
- Disabled: stored as `ACTIVE` with `scanStatus=SKIPPED`.

List filters accept `status` (`ACTIVE`, `ARCHIVED`, `QUARANTINED`) and
`scanStatus`. Responses include `scanStatus`, `scanDetail`, and `scannedAt`.
`builtin` scans for EICAR, executable headers (ELF/PE/Mach-O), PDF active or
embedded content, and OOXML VBA macros; `clamav` streams the buffer to a ClamAV
daemon over INSTREAM (`CLAMAV_HOST`, `CLAMAV_PORT`, `CLAMAV_TIMEOUT_MS`).

## Notifications

`GET /notifications`, `/notifications/unread-count`,
`/notifications/preferences`, `PUT /notifications/preferences`,
`POST /notifications`, `/notifications/read-all`,
`GET/PATCH/DELETE /notifications/:id(/read)`.
Read endpoints require `notification:read`; sending requires
`notification:manage`. Email delivery is queued through BullMQ and processed by
the worker (`MAIL_TRANSPORT=log` or `smtp`).

## Reports, audit, settings, billing

| Method | Path | Permission | Description |
|---|---|---|---|
| GET | `/reports/dashboard` | `report:read` | Role-aware aggregates |
| GET | `/reports/run?type=...` | `report:read` | Run one of `HEADCOUNT`, `TURNOVER`, `ATTENDANCE`, `LEAVE`, `PAYROLL`, `RECRUITMENT`, `TRAINING`, `PERFORMANCE`, `OFFBOARDING`; `format=json|csv|xlsx|pdf` (CSV/JSON inline envelope; XLSX/PDF streamed inline) |
| POST/GET | `/reports/exports` | `report:export` / `report:read` | Generate/list stored exports (`format`: `csv`/`xlsx`/`pdf`) |
| GET | `/reports/exports/:id` | `report:read` | Export metadata |
| GET | `/reports/exports/:id/download` | `report:export` | Download completed export (CSV/XLSX/PDF, streamed with private no-store headers) |
| GET | `/audit-logs`, `/audit-logs/:id` | `audit:read` | Audit query |
| GET | `/audit-logs/verify` | `audit:read` | Verify per-tenant audit hash chain |
| GET/PATCH | `/settings` | `settings:read` / `settings:manage` | Tenant profile, localization, features, branding |
| GET | `/billing/plans`, `/billing/subscription`, `/billing/invoices`, `/billing/invoices/:id` | `billing:read` | Plans, subscription, invoices |
| POST/PUT | `/billing/plans`, `/billing/subscription`, `/billing/invoices`, `/billing/invoices/:id/pay`, `/billing/invoices/:id/void` | `billing:manage` | Manage plans, subscription, invoices |

Plan limits are enforced when a tenant has a subscription: employee creation
(`POST /employees`), recruitment offer hiring, member invitations
(`POST /invitations`), and invitation acceptance check the latest subscription
row and return `409` with code `PLAN_EMPLOYEE_LIMIT_EXCEEDED` or
`PLAN_SEAT_LIMIT_EXCEEDED` when the configured limit is reached. Tenants
without a subscription are not blocked.

## Health and metrics

- `GET /health` (or `/api/v1/health`) — `{ status, database, redis, timestamp }`;
  `status` is `ok` only when database is reachable.
- `GET /health/live` — process liveness, no dependencies.
- `GET /health/ready` — returns `200` when healthy, `503` when database is down
  (Redis is reported separately).
- `GET /metrics` — Prometheus text exposition (`Content-Type:
  text/plain; version=0.0.4; charset=utf-8`, `Cache-Control: no-store`). The
  route is outside the `/api/v1` prefix and is hidden unless
  `METRICS_ENABLED=true` and `METRICS_TOKEN` is non-empty; require
  `Authorization: Bearer <METRICS_TOKEN>` (`404 METRICS_DISABLED` when disabled
  or unconfigured, `401 METRICS_UNAUTHORIZED` for a missing/wrong token).
  Includes Node/process defaults plus `http_requests_total`,
  `http_request_duration_seconds` (labels: `method`, `route`, `status`,
  `app="hrms-api"`), and dependency gauges `hrms_db_up` / `hrms_redis_up`.
  `/metrics` and health requests are excluded from HTTP request metrics.

## Background jobs

The worker process (`node dist/worker.js`) registers optional cron jobs through
`@nestjs/schedule`/`cron` when `SCHEDULED_JOBS_ENABLED=true`:

- `leave-accrual` — initializes/tops up monthly accrued leave balances and
  writes ledger entries (`ACCRUAL`/`CARRY_OVER`) idempotently.
- `carryover-expiry` — expires unused carry-over after the policy expiry month
  and writes `EXPIRY` ledger entries.
- `absence-detection` — for prior local days (`ABSENCE_LOOKBACK_DAYS`), creates
  `ABSENT` attendance summaries for scheduled working days without approved
  leave, holiday, existing summary, or attendance session; notifies the
  employee/manager (`ATTENDANCE` category).
- `document-retention` — purges soft-deleted documents older than
  `DOCUMENT_RETENTION_DAYS` (or tenant `features.documentRetentionDays`; `0`
  disables), deleting storage first and writing a
  `documents.retention_purged` audit entry.

Cron expressions, timezone, run-on-boot, retention, and advisory-lock behavior
are documented in `DEPLOYMENT.md`.
