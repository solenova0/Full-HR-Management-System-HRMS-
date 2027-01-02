# Security

This document records the implemented security controls, verification results,
and residual risks for the HRMS. It reflects the code as of 2027-01-02.

## Architecture and trust boundaries

- Browser talks to the Next.js web app (and `/api/v1` through the Caddy reverse
  proxy in the container stack).
- The API derives tenant context **only** from the verified JWT (`tid`, `mid`,
  `sub`); client headers such as `X-Tenant-Id` are ignored.
- PostgreSQL is accessed as the non-owner runtime role `hrms_app` (no
  `BYPASSRLS`). Tenant tables have `ENABLE` + `FORCE ROW LEVEL SECURITY` and
  policies keyed on `current_setting('app.tenant_id')`.
- `TenantPrismaService.run(tenantId, fn)` starts a transaction and sets
  `app.tenant_id` transaction-locally before queries, preventing connection pool
  leakage. Cross-tenant object lookups return `404`.
- Composite unique/foreign keys include `tenantId` so related rows cannot cross
  tenant boundaries.
- API and worker are separate processes sharing the same codebase and database;
  async work uses the transactional outbox and BullMQ/Redis.

## Authentication

| Control | Implementation |
|---|---|
| Password hashing | Argon2id (`memoryCost 19456`, `timeCost 2`, `parallelism 1`) |
| Password policy | Zod schema: 12–128 characters with at least one lowercase letter, one uppercase letter, and one digit (`packages/contracts/src/common.ts`) |
| Access token | Short-lived JWT (`ACCESS_TOKEN_TTL_SECONDS`, default 900s), held in browser memory only |
| Refresh token | Opaque random token stored hashed (`sha256`) in `refresh_tokens`; delivered in `HttpOnly`, `SameSite=Lax`, path-scoped `hrms_refresh` cookie |
| Rotation and reuse detection | `POST /auth/refresh` rotates the refresh token; reuse of a revoked/rotated token revokes the token family/session |
| CSRF | `hrms_csrf` cookie + `X-CSRF-Token` header (timing-safe comparison) required on `/auth/refresh` and `/auth/logout`; CORS restricts credentialed origins |
| Brute force | Per-IP rate limits on auth endpoints (login 60/5 min, register 30/10 min, resend-verification/forgot-password 20/10 min, etc.) via Redis with in-memory fallback, plus per-account failed-login lockout (5 attempts / 15 minutes by default; `AUTH_MAX_FAILED_LOGIN_ATTEMPTS` and `AUTH_LOCKOUT_MINUTES`) |
| Sessions | Server-side `sessions` records with `GET /auth/sessions` listing and `DELETE /auth/sessions/:id` revocation (current session cannot be revoked this way, 400); `DELETE /auth/sessions` signs out all other active sessions and revokes their refresh tokens; logout, password reset/change, and suspension revoke sessions |
| Email verification / password reset | Single-use hashed opaque tokens with expiry (24h / 1h); login requires `emailVerifiedAt`; `POST /auth/resend-verification` invalidates prior unused verification tokens and sends a fresh link; dev-only tokens returned in response when `NODE_ENV !== production` |
| Account lockout lifecycle | Failed password and MFA-code attempts increment per account; reaching the threshold returns `429 ACCOUNT_LOCKED` until expiry; successful password login, MFA verification, email verification, and password reset clear failed-attempt/lockout state |
| MFA (TOTP) | Per-user TOTP (RFC 6238, SHA-1, 6 digits, 30-second step, ±1 window), required when tenant settings `features.requireMfa=true` (login challenge mandatory; disable returns 409 `MFA_REQUIRED_BY_TENANT`); enrollment secret stored AES-256-GCM encrypted (`ENCRYPTION_KEY`), confirmed with a live code before activation; login issues a 5-minute MFA challenge JWT instead of a session; used TOTP steps are recorded to block replay; 8 one-time recovery codes issued once and stored as SHA-256 hashes; disable/regenerate require current password plus TOTP or recovery code; all MFA events audited |
| Multi-tenant login | Selection token issued after password and email-verification checks when one email maps to multiple tenants |
| Tenant suspension | Inactive tenant/membership/account checks on session validation/refresh |

### Known limitations

- Tokens are returned in development responses (`verificationToken`,
  `resetToken`, `invitationToken`) to make local testing possible; production
  mode omits them. Never run production with `NODE_ENV` other than `production`.
- MFA secrets are encrypted with `ENCRYPTION_KEY`; rotating that key without re-enrollment invalidates existing TOTP enrollments. MFA is optional by default, but tenants can require enrollment through `features.requireMfa`.

## Authorization (RBAC and data scope)

- Permission catalog, role-to-permission mapping, and role data scopes live in
  `packages/contracts/src/rbac.ts`.
- `JwtAuthGuard` validates JWT signature/expiry and verifies the session and
  membership/user/tenant statuses.
- `PermissionGuard` requires explicit permissions on routes; frontend route
  hiding is not used as a security boundary. Controllers use `@RequirePermissions`
  (all-of) or `@RequireAnyPermission` (any-of; used for attendance/leave read
  scopes so self/team/tenant readers and managers are admitted at the route
  boundary while services still enforce data scopes).
- Services enforce data scopes (`SELF`, `TEAM`, `DEPARTMENT`, `LOCATION`,
  `TENANT`) for employees, attendance, leave, payroll/payslips, documents,
  performance, training, onboarding/offboarding, and reports.
- Sensitive values (salary, national ID, bank account numbers) are encrypted at
  rest with AES-256-GCM (key derived from `ENCRYPTION_KEY`), masked in list
  responses, and only fully projected to authorized scopes. Bank account
  listings expose only `accountNumberLast4`.
- Privilege escalation guards: only owners/admins manage roles/members; the owner
  role cannot be granted by invitation; last-owner removal/demotion is blocked
  (see `access.service.ts`).
- Payroll separation of duties: the user who prepares a run cannot approve it
  (`SEPARATION_OF_DUTIES`), verified in the QA payroll flow.

## Input validation and injection prevention

- All DTOs use shared Zod schemas with unknown-key rejection; `ZodValidationPipe`
  applies globally and `ProblemDetailsFilter` maps errors to RFC 7807 responses
  without leaking stack traces or SQL internals.
- Database access uses Prisma query APIs and tagged parameterized raw SQL (RLS
  `set_config`), preventing SQL injection.
- Pagination/filter parameters are typed and bounded.
- HTML rendering uses React escaping; no `dangerouslySetInnerHTML` usage in the
  web app. API responses are JSON.
- The Next.js web app sends a per-request nonce-based CSP
  (`script-src 'self' 'nonce-…' 'strict-dynamic'`, no `'unsafe-eval'` in
  production), form `frame-ancestors 'none'`, and `object-src 'none'` from
  `apps/web/src/proxy.ts`; all framework/page script tags carry the matching
  nonce. `style-src` permits `'unsafe-inline'` for inline component/Next styles.

## File uploads and document access

- Uploads are multipart, max size `MAX_UPLOAD_BYTES` (default 10 MiB), with a
  MIME allowlist and magic-byte verification against the declared MIME type
  (`documents.service.ts`, `file-validation.ts`), plus randomized storage keys
  and SHA-256 checksums (`storage.service.ts`).
- Storage supports a private S3-compatible bucket (MinIO in Compose) or local
  disk outside the web root. Downloads stream through the API only after
  permission/visibility/scope checks and are recorded in
  `document_access_logs`.
- Cross-tenant document download/access-log requests return `404` (verified).
## Malware scanning and quarantine

- Every upload is scanned synchronously before metadata is committed. Mode is
  selected with `MALWARE_SCANNER` (`builtin` default, `clamav`, `disabled`).
- Built-in heuristic scanner (`documents/malware/heuristic-scanner.ts`) detects
  the EICAR test signature, ELF/PE/Mach-O executable headers, PDF active or
  embedded content (`/JavaScript`, `/JS`, `/Launch`, `/EmbeddedFile`,
  `/OpenAction`), and OOXML packages containing `vbaProject.bin`.
- ClamAV mode (`clamav-client.ts`) streams bytes with `zINSTREAM` framing to a
  configured daemon, bounded by `CLAMAV_TIMEOUT_MS` (default 5000ms) and a
  4 KiB response limit.
- Infected files are stored under a `quarantine/` prefix with document status
  `QUARANTINED` and scan status `INFECTED`; a `document.quarantined` audit event
  records file metadata and threat detail (never file contents). Quarantined
  downloads are rejected with `403 DOCUMENT_QUARANTINED` before access logging
  or storage reads.
- Scanner failure fails closed by default (`MALWARE_SCAN_FAIL_CLOSED=true`):
  upload returns `422 MALWARE_SCAN_FAILED` and nothing is stored. Operators can
  explicitly set fail-open (document stored `ACTIVE` with `scanStatus=FAILED`).
  Disabling scanning stores `scanStatus=SKIPPED`.
- Residual risk: the built-in scanner is signature/heuristic based, not a
  general-purpose antivirus engine. Untrusted deployments should run ClamAV mode
  (or disable uploads of risky types) and monitor scanner failures. Scanning is
  inline during upload; async rescanning of already-stored files is not
  implemented.

## Transport, headers, and secrets

- Helmet is enabled on the API (with cross-origin resource policy for file
  downloads); CORS allowlist is configured via `CORS_ORIGINS` with credentials.
- The Next.js proxy sets `Content-Security-Policy`,
  `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, and
  `Permissions-Policy`; HSTS is emitted only in production over HTTPS (using
  `x-forwarded-proto`). Caddy adds `X-Content-Type-Options`, `X-Frame-Options`,
  `Referrer-Policy`, `Permissions-Policy`, HTTPS-only HSTS, and strips `Server`
  in the container deployment. Do not add a conflicting static CSP at an edge
  proxy/CDN.
- Cookies become `Secure` when `COOKIE_SECURE=true` (set in production).
- Secrets are provided through environment variables; `.env` is gitignored.
  `.env.example` contains placeholders only.
- CI security workflow runs `pnpm audit --prod --audit-level high` and Gitleaks
  secret scanning (`.gitleaks.toml` allowlists documented placeholders).
- `pnpm.overrides` pins patched versions of transitive packages (`deepmerge-ts`,
  `effect`, `parse5`) to remove known high-severity advisories.

### Residual risks

- CSP uses `style-src 'unsafe-inline'` (required for inline React/Next style
  attributes); script execution is nonce/strict-dynamic constrained. No external
  WAF, intrusion detection, or SIEM shipping is bundled.
- `GET /metrics` is implemented but disabled unless `METRICS_ENABLED=true` and
  `METRICS_TOKEN` is set; it requires a constant-time-checked bearer token and
  is not routed by the default Caddy config. No bundled Prometheus/Grafana,
  alerting, or structured log shipping; configure external monitoring and log
  aggregation for production.
- MFA is optional by default and centrally enforceable per tenant via
  `features.requireMfa`; see Authentication limitations above.

## Audit and logging

- Mutations and security events write `audit_logs` rows with tenant, actor,
  action, entity, redacted before/after snapshots, IP, and user agent.
- Audit rows are hash-chained per tenant (`previousHash` → `hash`) and
  `GET /audit-logs/verify` recomputes the chain to detect tampering.
- Request correlation uses `X-Request-ID`; errors include `requestId`.
- Passwords/tokens/secrets are not logged. Structured logging is minimal Nest
  logger output; shipping to a centralized log stack is an operational task.

## Verification performed (2027-01-02 coverage pass)

- Full local `pnpm test` passed API 50 suites/333 tests and web 17 files/59
  tests (392 total); `pnpm build` 4/4, `pnpm lint` 6/6, and `pnpm typecheck`
  6/6 passed 2027-01-02.
- New suites directly exercise tenant/employee scoping and permission behavior
  for attendance, leave, employees, organization, training, performance, and
  recruitment, plus audit query/hash-chain checks, health readiness checks,
  outbox retry/rollback behavior, queue config/producer safety, and email
  recipient/link handling.
- Backup verification workflow fix builds `@hrms/contracts` before seeding and
  retains `backup-verification.log` as an artifact; re-dispatch pending push.

## Verification performed (2027-01-01 sessions/reporting/access pass)

- `auth.service.spec.ts` (26 tests) covers active-session listing with current
  marker, refusal to revoke the current session (400
  `CANNOT_REVOKE_CURRENT_SESSION`), revocation of another active session with
  refresh-token invalidation and `auth.session_revoked` audit, 404 for
  unknown/revoked/expired sessions, and revoking all other active sessions with
  audit count (0 revoked is a no-op). MFA tests cover tenant `requireMfa` login
  enforcement and `MFA_REQUIRED_BY_TENANT` disenrollment denial.
- `access.service.spec.ts` (6 tests) covers tenant/self/team/department/location
  scopes, nested reporting/department traversal, missing-employee fallbacks,
  and `EMPLOYEE_OUT_OF_SCOPE` denial.
- `route-permissions.spec.ts` (29 tests) verifies attendance/leave any-of
  route permissions and that every module route handler declares permission
  metadata except intentionally authenticated self-service `GET /employees/me`.
- `notifications.service.spec.ts` and `settings.service.spec.ts` cover
  ownership/recipient validation and settings audit diffs; 2027-01-01 local run
  passed API 31 suites/202 tests and web 17 files/59 tests (superseded by the
  2027-01-02 392-test run).

## Verification performed (2026-12-31 MFA pass)

- Added RFC 6238/4226 vector tests for TOTP/base32 (`totp.spec.ts`), 10 MFA
  service unit tests (`mfa.service.spec.ts`), and 6 auth challenge unit tests
  (login challenge, valid TOTP with replay-step tracking, replay rejection,
  recovery-code consumption, failed-attempt lockout, expired challenge token).
- Added a Playwright auth-security test covering the MFA challenge UI step and
  intercepted verify request; full live enrollment/disable checks remain
  local/staging validation tasks.

## Verification performed (2026-12-29 auth security pass)

- `apps/api/src/modules/auth/auth.service.spec.ts` added 9 unit tests covering
  unverified-login denial, threshold lockout, active lock rejection without
  password verification, lock-expiry attempt reset, successful-login reset,
  resend token invalidation/email/audit, generic verified/unknown resend
  responses, and lockout clearing on verification/password reset.
- Live fresh-tenant flow against the API: register `201`; unverified login
  `403 EMAIL_NOT_VERIFIED`; resend `200` (new dev token) and old token then
  `400 INVALID_TOKEN`; four wrong passwords `401 INVALID_CREDENTIALS` and fifth
  plus subsequent correct password `429 ACCOUNT_LOCKED`; verifying the new token
  `200`; login after verification `200` with access token; DB row confirmed
  `emailVerifiedAt` set with `failedLoginAttempts=0`, `lockedUntil=NULL`;
  audit contained `auth.verification_requested` and `auth.email_verified`.
  Throwaway QA tenant/user were removed.
- Live verified-account resend returned generic `200 {sent:true}` without
  creating tokens; unknown-email login returned generic `401`; seeded demo
  `POST /auth/logout` with CSRF returned `200 {loggedOut:true}`.
- Playwright `e2e/auth-security.spec.ts` verified the login resend UI flow with
  intercepted API responses; full E2E suite passed 7/7.
- Fresh four-migration deploy on scratch DB `hrms_auth_scratch` confirmed
  `users.failedLoginAttempts` (integer, not null, default 0) and
  `users.lockedUntil` (nullable timestamp); scratch DB dropped.

## Verification performed (2026-12-27 hardening pass)

- `GET /login` on the built web server returned a nonce-based CSP; all 18
  script tags carried the header nonce, and `X-Content-Type-Options`,
  `X-Frame-Options`, `Referrer-Policy`, and `Permissions-Policy` were present;
  Playwright asserts this in `e2e/smoke.spec.ts`.
- Playwright smoke suite passed with CSP active (4/4), including login and
  navigation across all module routes with no API 4xx/5xx responses.
- `GET /metrics`: no/wrong bearer returned `401`, valid bearer returned `200`
  with `http_requests_total`, duration histogram, and `hrms_db_up{...} 1` /
  `hrms_redis_up{...} 1`; a subsequent scrape confirmed `/metrics` itself was
  excluded from HTTP metrics.
- Plan limit enforcement live checks on a throwaway QA tenant with a temporary
  plan (`employeeLimit=1`, `seats=1`): employee create returned `409
  PLAN_EMPLOYEE_LIMIT_EXCEEDED`; invitation returned `409
  PLAN_SEAT_LIMIT_EXCEEDED`; after restoring the original plan, employee create
  returned `201`. Temporary plan removed.
- Worker scheduled jobs ran once-on-boot across 38 local tenants with 0
  failures; repeat leave accrual changed 0 balances (idempotent).

## Verification performed (2026-12-26)

- Unauthenticated access to protected endpoints returned `401`.
- Employee-session requests to `/employees`, `/audit-logs`, `/reports/dashboard`,
  and `/payroll/runs` returned `403 MISSING_PERMISSION`; `/employees/me`,
  `/payslips`, `/leave/requests`, `/documents`, `/settings` returned `200`.
- Manager session could read employees/attendance/leave but received `403` for
  audit logs and payroll runs.
- Cross-tenant reads of employee, document, leave request, and reports/dashboard
  returned `404`/tenant-scoped empty results for a freshly registered tenant.
- Payroll self-approval returned `403 SEPARATION_OF_DUTIES`.
- Duplicate attendance check-in returned `409`.
- Invalid login returned generic `401 INVALID_CREDENTIALS`.
- Document upload/download and access log worked; text file content round-tripped.
- `pnpm audit --prod --audit-level high` reported no known vulnerabilities after
  overrides; Gitleaks reported no leaks.
- Security test automation is currently limited to unit/E2E smoke tests and the
  executed QA checklists; expand automated integration security tests (see
  `TESTING.md` and `KNOWN_ISSUES.md`).

## Reporting

Do not open public issues for vulnerabilities. Contact the repository owner with
reproduction steps and impact. Rotate any exposed secrets immediately.
