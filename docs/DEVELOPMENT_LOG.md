# Development Log

Chronological record of decisions, milestones, and implementation progress.
Updated at every meaningful step.

---

## 2026-12-21 — Repository Audit and Architecture Design

**State:** Pre-implementation

### Actions

- Inspected the repository: working tree empty, zero commits, unborn `main`,
  no tags/stashes, remote reachable but empty.
- Searched local workspace and agent records for an existing HRMS SRS or starter
  code; none found.
- Received the master prompt and preserved it as `docs/MASTER_PROMPT.md`.
- Received the final QA and release audit brief and preserved it as
  `docs/QA_AUDIT_PROMPT.md`.
- Confirmed the complete SRS was not supplied; created `docs/SRS.md` as a
  placeholder and marked SRS mapping `BLOCKED` in traceability.
- Created `docs/PROJECT_AUDIT.md` with repository state, missing functionality,
  risks, security considerations, and recommended order.
- Designed and documented the architecture in `docs/ARCHITECTURE.md`:
  - Modular monolith with 23 backend modules and 16 frontend feature modules.
  - pnpm/Turborepo monorepo with shared Zod contracts.
  - Shared PostgreSQL schema with `tenant_id`, composite tenant-safe foreign
    keys, forced RLS, and transaction-local tenant context.
  - Access JWT in memory plus rotating refresh token cookie with reuse
    detection.
  - RBAC permissions plus data scopes and field-level protection.
  - Transactional outbox plus BullMQ with separate API and worker entrypoints.
  - Private S3 storage with API-mediated uploads and authorized downloads.
  - Versioned payroll rules, Decimal arithmetic, immutable finalized snapshots.
  - Independent QA audit integrated at Phase 9 and continuous phase gates.
- Created `docs/DATABASE_DESIGN.md` with entities, constraints, indexes,
  exclusion constraints, RLS policies, migration strategy, seed and retention
  design.
- Created `docs/REQUIREMENTS_TRACEABILITY.md` baseline tracing the master
  prompt and QA audit requirements using `MP-*`, `SEC-*`, `E2E-*`, `QA-*`
  identifiers. SRS mapping remains `BLOCKED`.
- Created `docs/IMPLEMENTATION_PLAN.md` with 10 phases (0–9), estimates,
  dependencies, exit criteria, risks, and quality gates.
- Created `README.md` describing the current design-only status and next steps.

### Decisions

- No implementation started; owner explicitly requested an architecture review
  before implementation.
- SRS-specific payroll, leave, and requirement details will not be invented.
- Requirements derived from the master prompt use provisional `P0`/`P1`
  classifications until the SRS is available.
- All application requirements remain `NOT_STARTED`; no tests have been
  executed.

### Open Blockers

- Architecture approval pending.
- Complete SRS not supplied.

### Next

- Wait for owner approval of `docs/ARCHITECTURE.md` and database design.
- Obtain the SRS or explicit authorization to use the master prompt as the sole
  requirements baseline.
- Begin Phase 0 foundations after approval.

---

## 2026-12-26 — Implementation, QA, and Release Readiness Pass

**State:** Core implementation complete and functionally verified; staging
validation pending.

### Actions

- Implemented the monorepo: pnpm/Turborepo workspace, shared Zod contracts and
  permission catalog, NestJS API + worker, Next.js App Router web application,
  Prisma schema/migration/seed, and all core HRMS modules (auth, RBAC/tenancy,
  organization, employees, documents, attendance, leave, payroll, recruitment,
  onboarding, offboarding, performance, training, notifications, settings,
  billing, reports, audit, workers, health).
- Verified PostgreSQL forced RLS and tenant isolation; executed cross-tenant
  404, role/permission 403, duplicate check-in 409, and payroll
  separation-of-duties checks against live fresh tenants and demo data.
- Executed end-to-end API flows for registration, employee management,
  attendance, leave, payroll (calculate → submit → approve → finalize →
  payslips), documents, reports, recruitment/hire, onboarding/offboarding,
  performance, training, invitations, and billing plans.
- Added regression/QA fixes: upload magic-byte validation (9 unit tests),
  `/health/live` and `/health/ready`, dependency overrides clearing production
  high advisories, `.env.example` queue/upload/swagger variables.
- Added deployment and operations assets: multi-stage non-root API/web
  Dockerfiles, full Compose stack (Postgres, Redis, MinIO + init, Mailpit,
  migrate, API, worker, web, Caddy), Caddyfile, `backup.sh`/`restore.sh`,
  `.dockerignore`, `.gitleaks.toml`.
- Added `.github/workflows/ci.yml`, `docker.yml`, `security.yml` for
  quality/E2E, image builds, dependency audit, and secret scanning.
- Executed backup/restore drill into scratch DB (`hrms_restore_test`: 38
  tenants, 1 migration) and dropped scratch DB.
- Passed `pnpm build`, `pnpm lint`, `pnpm typecheck`, `pnpm test` (API 3
  suites/15 tests; web 3 files/11 tests), `pnpm test:e2e` (3/3 Playwright),
  `pnpm audit --prod --audit-level high`, Gitleaks, `docker compose config -q`.
- Created `docs/API_DOCUMENTATION.md`, `SECURITY.md`, `TESTING.md`,
  `DEPLOYMENT.md`, `KNOWN_ISSUES.md`, `FINAL_QA_REPORT.md`,
  `FINAL_COMPLETION_REPORT.md`; refreshed README, PROJECT_AUDIT, traceability,
  and this log.

### Decisions

- Do not invent SRS-specific rules: `docs/SRS.md` remains a placeholder and
  `GOV-001` stays `BLOCKED`; the master prompt/design docs are the working
  baseline.
- Do not add a Compose project `name`; preserve compatibility with existing
  `full-hr-management-system-hrms-*` containers.
- Keep dev/local credentials in `.env.example` and Compose defaults clearly
  local-only; production secrets must come from a secret manager.
- Record remaining gaps (scheduled accrual/absence/retention jobs, malware
  scanning, CSP/MFA, metrics, PDF/XLSX exports, auto-onboarding for direct
  employee creation, plan-limit enforcement on create, expanded automated
  integration/security suites) rather than claiming full production readiness.

### Findings

- No Critical/High defects in executed checks.
- Medium/Low limitations captured in `docs/KNOWN_ISSUES.md` and
  `docs/FINAL_QA_REPORT.md`; production/staging deployment and managed-service
  validation were not possible in this environment.

### Next

- Supply SRS and map acceptance criteria.
- Run CI workflows in GitHub Actions; build/verify web image and full Compose
  stack; deploy to staging with TLS/managed services.
- Address or risk-accept Medium/Low items and run a production-like restore
  drill.

---

## 2026-12-27 — Medium Hardening Pass

**State:** Approved medium hardening batch implemented and verified locally:
scheduled jobs, plan-limit enforcement, Prometheus metrics, and nonce-based
CSP/security headers. No Prisma schema migration was required.

### Actions

- Implemented worker scheduled jobs (`scheduled-jobs` module):
  - `ScheduledJobsService` registers `leave-accrual`, `carryover-expiry`,
    `absence-detection`, and `document-retention` crons via `@nestjs/schedule`
    + `cron` when `SCHEDULED_JOBS_ENABLED=true`; optional
    `SCHEDULED_JOBS_RUN_ON_BOOT=true` runs all jobs once.
  - Each job enforces RLS per tenant through `TenantPrismaService.run`, takes
    `pg_try_advisory_xact_lock(hashtextextended('scheduled:<job>:<tenant>', 0))`,
    skips locked tenants, isolates per-tenant errors, and logs summary counts.
  - Leave accrual initializes/tops up `leave_balances` and writes
    `ACCRUAL`/`CARRY_OVER` ledger entries; carryover expiry writes `EXPIRY`
    entries after the policy expiry month; absence detection uses tenant
    timezone/lookback, work schedule day, holidays, approved leave, and existing
    summary/session checks before creating `ABSENT` summaries and `ATTENDANCE`
    notifications; retention is opt-in (global `DOCUMENT_RETENTION_DAYS` or tenant
    `features.documentRetentionDays`, explicit `0` disables), deletes storage
    first, removes logs/rows, and audits `documents.retention_purged`.
  - Added shared pure `leave-balance.calculator.ts` and `timezone.ts`; refactored
    `leave.service.ts` to use the shared calculator. Wired scheduling only into
    `WorkerModule`.
- Implemented plan-limit enforcement (`KI-011`):
  - Added `PlanLimitsService` in subscriptions: locks the latest tenant
    subscription row `FOR UPDATE`, resolves its plan, and counts active
    non-terminated employees and active memberships; no subscription means no
    enforcement; errors are `PLAN_EMPLOYEE_LIMIT_EXCEEDED` /
    `PLAN_SEAT_LIMIT_EXCEEDED` (409).
  - Enforced at employee create, recruitment offer hire, invitation create, and
    invitation acceptance (seat check + employee check when invitation creates
    an employee). Updated module imports and `SubscriptionsService` usage.
- Implemented Prometheus metrics (`KI-006`):
  - Added `metrics` module with `Registry`, Node/process defaults,
    `http_requests_total`, `http_request_duration_seconds` (method/route/status),
    and `hrms_db_up`/`hrms_redis_up` gauges; global interceptor records finished
    HTTP requests and skips `/metrics` and health paths.
  - `GET /metrics` is excluded from the `/api/v1` global prefix, requires
    `METRICS_ENABLED=true` plus non-empty `METRICS_TOKEN`, validates the bearer
    token with `timingSafeEqual`, returns `404 METRICS_DISABLED` or `401
    METRICS_UNAUTHORIZED`, and sets Prometheus content type + `no-store`.
- Implemented CSP/security headers (`KI-005` narrowed):
  - Added pure `apps/web/src/lib/security-headers.ts` and Next 16
    `apps/web/src/proxy.ts` generating a per-request nonce; CSP uses
    `script-src 'self' 'nonce-…' 'strict-dynamic'` (+ `'unsafe-eval'` only in
    dev), `style-src 'self' 'unsafe-inline'`, API origin in `connect-src` when
    `NEXT_PUBLIC_API_URL` is absolute, dev HMR `ws:`/`wss:`, and
    `frame-ancestors 'none'`; sets static security headers and production+
    HTTPS-only HSTS.
  - Root layout awaits `connection()` so pages render dynamically and Next
    attaches the request nonce to scripts; Caddy adds `Permissions-Policy` and
    HTTPS-only HSTS while retaining existing headers.
- Added dependencies `prom-client@15.1.3` and `cron@4.4.0` to `@hrms/api`; updated
  `.env.example` and Compose env with metrics/scheduled-job/retention settings.
- Added unit tests for leave calculator, timezone, scheduled jobs, plan limits,
  metrics controller, and web security headers; added Playwright CSP/security
  header assertion.
- Updated `KNOWN_ISSUES.md`, `REQUIREMENTS_TRACEABILITY.md`, `TESTING.md`,
  `DEPLOYMENT.md`, `API_DOCUMENTATION.md`, `SECURITY.md`, and `README.md`.

### Decisions

- Use Next 16's `proxy.ts` convention instead of deprecated `middleware.ts`;
  nonce CSP requires dynamic rendering, so root layout opts in with
  `await connection()`.
- Keep scheduled-job instantiation worker-only. Compose shares the API env
  anchor, but the API module does not import `ScheduledJobsModule`; advisory
  locks and idempotent writes make retries and multi-worker deployments safe.
- Leave retention disabled by default (`DOCUMENT_RETENTION_DAYS=0` until
  explicitly configured globally or per tenant); delete storage before DB rows
  so a storage failure leaves the document retryable.
- Narrow known issues honestly rather than closing broader items: periodic
  automated backup verification (KI-002), MFA/email-verification enforcement and
  per-account lockout (KI-005), external monitoring/alerting/log shipping
  (KI-006), and expanded integration/security suites (KI-004) remain open.
- CSP keeps `style-src 'unsafe-inline'` for inline component/Next styles while
  constraining scripts via nonce + `strict-dynamic`; no `unsafe-eval` in
  production.

### Findings

- Verified 2026-12-27: `pnpm build` 4/4, `pnpm lint` 6/6, `pnpm typecheck` 6/6,
  `pnpm test` API 8 suites/38 tests + web 4 files/15 tests (53 total),
  `pnpm test:e2e` 4/4 with CSP active, `prisma validate`, `pnpm audit --prod
  --audit-level high` clean, and `docker compose config -q`.
- Live worker smoke with `SCHEDULED_JOBS_ENABLED=false
  SCHEDULED_JOBS_RUN_ON_BOOT=true` ran all four jobs across 38 local tenants with
  0 failures: leave accrual examined 288/changed 254; carryover expiry,
  absence detection, and retention examined 0/changed 0 (absence target was a
  Saturday; retention disabled). Immediate repeat leave accrual changed 0. A
  separate worker smoke with `SCHEDULED_JOBS_ENABLED=true` registered all four
  cron jobs with default expressions/timezone and shut down cleanly on SIGTERM.
- Live `/metrics` returned 401 without/wrong bearer and 200 with token,
  reporting HTTP + dependency metrics; `/metrics` scrapes were excluded from
  HTTP metrics.
- Live CSP check on built `/login`: header nonce matched all 18 script tags;
  static security headers present; Playwright now asserts this.
- Live plan-limit check on throwaway QA tenant `qa-limit-my66mnx6` with a temp
  plan (`employeeLimit=1`, `seats=1`): employee create → 409
  `PLAN_EMPLOYEE_LIMIT_EXCEEDED`, invitation → 409 `PLAN_SEAT_LIMIT_EXCEEDED`;
  after restoring original plan, employee create → 201; temp plan deleted.
- The live worker run initialized 254 leave balances in the local QA database
  (expected job behavior); no schema changes or new commit were made.

### Next

- Review/commit the hardening changes; rebuild Docker images and run CI.
- Configure external Prometheus scraping/alerts and centralized logging in
  staging; exercise failure injection and secret rotation where applicable.
- Automate periodic backup restore verification, and add MFA/email-verification
  enforcement/per-account lockout if required by policy.
- Expand committed integration/authorization/tenant-isolation/concurrency
  suites and complete staging/full-Compose validation.

---

## 2026-12-28 — OFF-002 Exit Interviews and Clearance Completion

**State:** Implemented and verified locally; uncommitted pending review.

### Actions

- Added Prisma `ExitInterview` model and migration
  `20261228000000_exit_interviews` for `exit_interviews` with:
  - tenant FK, composite `(tenantId, offboardingId)` FK to
    `offboarding_instances` (cascade), and `conductedByUserId` FK to `users`;
  - unique `offboardingId`, `interviewDate` date, `responses` JSONB,
    `overallFeedback`, `rehireEligible`, and timestamps;
  - forced tenant RLS policy and `hrms_app` SELECT/INSERT/UPDATE/DELETE grants.
- Added `recordExitInterviewSchema` / `exitInterviewResponsesSchema` in
  `@hrms/contracts` and `RecordExitInterviewDto`.
- Extended `OffboardingService`:
  - list responses include an `exitInterview` summary or `null`;
  - detail responses include full `exitInterview` with `conductedBy` user;
  - `PUT /offboarding/instances/:id/exit-interview` idempotently creates or
    updates the interview, enforces tenant visibility, rejects cancelled
    offboarding with `409 OFFBOARDING_CANCELLED`, and audits concise
    before/after summaries (`responses` keys only, not full free text).
- Extended the offboarding page:
  - list shows `Recorded` / `Not recorded` exit-interview badges;
  - detail dialog shows recorded interview details and, for
    `onboarding:manage`, a form for interview date, rehire eligibility, reason
    for leaving, what went well, areas for improvement, and overall feedback;
  - preserves unknown prior JSON response keys when updating through the UI.
- Added `apps/api/src/modules/offboarding/offboarding.service.spec.ts` covering
  create/update, audit, error paths, and clearance auto-completion/outbox event
  when the final task completes.
- Added `apps/web/e2e/offboarding.spec.ts` covering the end-to-end exit
  interview recording flow.
- Updated API docs, architecture route path, database design note, traceability
  (OFF-002 → `TESTED`), known issues (KI-004 counts, KI-010 narrowed), and
  testing evidence.

### Decisions

- Keep exit interviews independent of checklist completion: any non-cancelled
  instance can receive or update an exit interview, including completed ones;
  checklist completion continues to auto-complete the offboarding instance and
  emit `offboarding.completed`.
- Store flexible `responses` JSON for SRS-agnostic interview questions while
  the UI captures common fields; API audit logs record response keys and flags
  rather than full free-text content.
- Use `PUT` as an idempotent upsert keyed by offboarding instance.

### Findings

- Fresh migration deploy on scratch DB applied both migrations successfully and
  confirmed forced RLS on `exit_interviews`; scratch DB dropped.
- Local full verification on 2026-12-28: `pnpm build` 4/4, `pnpm lint` 6/6,
  `pnpm typecheck` 6/6, `pnpm test` API 9 suites/43 tests + web 4 files/15 tests
  (58 total), `pnpm test:e2e` 5/5 passed, Prisma validate passed.
- Live API check on seeded demo offboarding: invalid date → `400
  VALIDATION_ERROR`; create and update → `200` with same id, list/detail
  summaries, `Hannah Reyes` interviewer, and `recorded`/`updated` audit rows;
  `hrms_app` with a different tenant context saw `0` exit-interview rows.
- Local demo offboarding instance for Marco now has a recorded exit interview
  from live/E2E verification; this is a local QA artifact.

### Next

- Review/commit the OFF-002 changes and push after verification.
- Implement OFF-003 final settlement/payroll adjustment integration.
- Continue remaining traceability gaps (KI-003 malware scanning, KI-005
  MFA/email-verification/account lockout, KI-002 backup verification automation).

---

## 2026-12-28 — OFF-003 Final Settlement Payroll Adjustments

**State:** Implemented and verified locally; uncommitted pending review.

### Actions

- Added migration `20261228010000_final_settlement_adjustments` extending
  `payroll_adjustments` with nullable `offboardingId`, composite index
  `(tenantId, offboardingId)`, and composite FK to
  `offboarding_instances(tenantId, id)` with `ON DELETE SET NULL (offboardingId)`.
- Added contracts/DTO support for linked final-settlement adjustments
  (`finalSettlementAdjustmentSchema`, `FinalSettlementAdjustmentDto`) and
  granted `payroll_officer` the `onboarding:read` permission so payroll staff
  can open offboarding records without granting HR payroll access.
- Refactored `PayrollService` with transaction-aware
  `createAdjustmentInTransaction` / `deleteAdjustmentInTransaction` helpers:
  - persist optional `offboardingId`, reset `CALCULATED`/`FAILED` runs to
    `DRAFT`, and include `offboardingId` in audit before/after and metadata;
  - keep existing run adjustment routes as wrappers over the helpers.
- Extended `OffboardingService`/`OffboardingController` with:
  - `GET /offboarding/instances/:id/final-settlement` (`payroll:read_all`);
  - `POST /offboarding/instances/:id/final-settlement` (`payroll:manage`);
  - `DELETE /offboarding/instances/:id/final-settlement/adjustments/:adjustmentId`
    (`payroll:manage`);
  - eligibility checks for open periods, editable runs, employment dates, and
    active salary assignments; guards for cancelled offboarding, locked runs,
    missing/mismatched records, and tenant visibility.
- Added offboarding UI `FinalSettlementSection` (read/add/delete permissions,
  eligible-run selector, component lookup, calculated-run reset warning) and a
  `Final settlement` badge on linked payroll run detail adjustments.
- Added unit tests (`payroll.service.spec.ts`, expanded
  `offboarding.service.spec.ts`) and Playwright coverage for adding/deleting a
  linked final-settlement adjustment.
- Updated API docs, database design, architecture, traceability (OFF-003 →
  `TESTED`, PAY-016 evidence), known issues (KI-004 counts, KI-010 narrowed),
  testing evidence, and README status.

### Decisions

- Keep statutory formulas (leave encashment, gratuity, etc.) out of scope until
  the authoritative SRS is available (KI-001/KI-010); final settlement records
  manual, auditable payroll adjustments linked to offboarding.
- Keep cross-module access through `PayrollModule` transactional helpers rather
  than direct offboarding writes to payroll tables.
- Reset calculated/failed runs to draft when linked adjustments change so stale
  totals cannot be submitted or finalized.
- Preserve payroll adjustment history with `ON DELETE SET NULL (offboardingId)`
  if an offboarding instance is removed.
- Do not tighten the offboarding task-update route guard: employee self-service
  relies on `onboarding:read`, and the service already blocks non-manage,
  non-owner updates.

### Findings

- Fresh migration deploy on scratch DB `hrms_off003_scratch` applied all three
  migrations; confirmed nullable `offboardingId`, composite index, and FK
  `ON DELETE SET NULL ("offboardingId")`; scratch DB dropped.
- Local verification on 2026-12-28: `pnpm build` 4/4, `pnpm lint` 6/6,
  `pnpm typecheck` 6/6, `pnpm test` API 10 suites/53 tests + web 4 files/15 tests
  (68 total), `pnpm test:e2e` 6/6 passed.
- Live API checks on seeded demo: payroll officer has `onboarding:read` and
  settlement access; HR GET → `403 MISSING_PERMISSION`; created linked
  `321.45` addition (`201`) and calculated run included it (`totalGross
  648321.45`); delete reset run to `DRAFT` with zero totals; create/delete audit
  rows include `offboardingId`; FK deletion probe set `offboardingId` NULL while
  preserving tenant; `hrms_app` saw own-tenant row `1` and cross-tenant `0`.
- Local QA artifacts: E2E/live checks left the seeded demo offboarding record
  intact, with a local `2099-12` payroll period and draft `E2E Final Settlement
  2099-12` run; adjustment rows were cleaned up.

### Next

- Review/commit the OFF-003 changes and push after verification; check GitHub CI.
- Continue remaining traceability gaps (KI-003 malware scanning, KI-005
  MFA/email-verification/account lockout, KI-002 backup verification automation).

---

## 2026-12-29 — Auth Login Security (Email Verification + Per-Account Lockout)

**State:** Implemented and verified locally.

### Actions

- Added migration `20261229000000_auth_login_security` adding
  `users.failedLoginAttempts` (integer, not null, default `0`) and
  `users.lockedUntil` (nullable timestamp).
- Added configurable defaults in `@hrms/config` and `.env.example`:
  `AUTH_MAX_FAILED_LOGIN_ATTEMPTS=5`, `AUTH_LOCKOUT_MINUTES=15`.
- Extended auth contracts/DTOs with `resendVerificationSchema` /
  `ResendVerificationDto` and added `POST /auth/resend-verification`
  (`@Public`, 20/10 min rate limit).
- Updated `AuthService`:
  - enforce `emailVerifiedAt` in `login` and `completeLogin` with
    `403 EMAIL_NOT_VERIFIED`;
  - track failed password attempts and lock accounts at the threshold with
    `429 ACCOUNT_LOCKED`; reject locked accounts before password verification;
    start a fresh attempt window after expiry; clear attempts on successful login;
  - clear failed-attempt/lockout state on email verification and password reset;
  - implement `resendVerification`: generic response for unknown/verified
    accounts, invalidate prior unused `EMAIL_VERIFICATION` tokens, create a fresh
    24-hour hashed token, emit `EMAIL_SEND` outbox event, write
    `auth.verification_requested` audit row, and return dev-only token outside
    production.
- Updated login UI to detect `EMAIL_NOT_VERIFIED` and offer “Resend verification
  email” plus a token-entry link; local dev responses with a token redirect to
  `/verify-email`.
- Added 9 unit tests in `apps/api/src/modules/auth/auth.service.spec.ts` and a
  Playwright login-security UI test in `apps/web/e2e/auth-security.spec.ts`.
- Updated README, API documentation, architecture, database design, security,
  traceability, known issues, and testing evidence.

### Decisions

- Use `403 EMAIL_NOT_VERIFIED` only after valid credentials, preserving generic
  credential failures; use `429 ACCOUNT_LOCKED` for active or newly triggered
  lockouts without revealing whether an email exists.
- Keep resend responses generic (`{sent:true}`), invalidate older unused
  verification tokens before issuing a new one, and keep dev-only token return
  gated by `NODE_ENV !== production`.
- Clear lockout on successful login, email verification, and password reset so
  legitimate account recovery is not blocked; keep failed attempts bounded.
- Default thresholds (5 attempts / 15 minutes) are environment-configurable.

### Findings

- Fresh migration deploy on scratch DB `hrms_auth_scratch` applied all four
  migrations; confirmed `failedLoginAttempts` integer not null default `0` and
  nullable `lockedUntil`; scratch DB dropped.
- Local verification on 2026-12-29: `pnpm build` 4/4, `pnpm lint` 6/6,
  `pnpm typecheck` 6/6, `pnpm test` API 11 suites/62 tests + web 4 files/15 tests
  (77 total), `pnpm test:e2e` 7/7, Prisma validate passed.
- Live fresh-tenant checks: register `201`; unverified login `403
  EMAIL_NOT_VERIFIED`; resend `200` and old token `400 INVALID_TOKEN`; attempts
  1–4 `401 INVALID_CREDENTIALS`; fifth and subsequent correct login `429
  ACCOUNT_LOCKED`; new-token verify `200`; login `200`; DB showed
  `emailVerifiedAt` set, `failedLoginAttempts=0`, `lockedUntil=NULL`; audit
  contained `auth.verification_requested` and `auth.email_verified`. Throwaway
  QA tenant/user were removed.
- Live checks also confirmed demo logout with CSRF `200 {loggedOut:true}`,
  verified-account resend generic `200 {sent:true}`, and unknown-email login
  `401 INVALID_CREDENTIALS`.

### Next

- Review/commit the auth login-security changes and push after verification;
  check GitHub CI.
- Continue remaining traceability gaps (KI-003 malware scanning, KI-005 MFA,
  KI-002 backup verification automation).

---

## 2026-12-31 — Optional TOTP MFA (KI-005)

**State:** MFA implemented, unit-tested, and committed; documentation updated.

### Actions

- Added `User` MFA columns and migration `20261231000000_mfa` (`mfaEnabled`,
  encrypted `mfaSecret`/`mfaPendingSecret`, `mfaPendingExpiresAt`,
  `mfaBackupCodes`, `mfaLastUsedStep`, `mfaEnabledAt`).
- Added MFA configuration/env defaults (`MFA_ISSUER`,
  `MFA_ENROLLMENT_TTL_MINUTES`, `MFA_TOKEN_TTL_SECONDS`) and Zod contracts/DTOs.
- Implemented RFC 6238/4226 TOTP helper, base32 codec, recovery-code helpers
  (SHA-256 hashed `XXXX-XXXX` codes), `MfaService` enrollment/confirm/disable/
  regenerate/verify, and replay protection via last-used time step.
- Extended login to return a short-lived `mfaToken` challenge for MFA-enabled
  accounts; added public `POST /auth/mfa/verify` and authenticated management
  endpoints (`GET /auth/mfa/status`, `POST /auth/mfa/enroll`, `confirm`,
  `disable`, `recovery-codes/regenerate`). Failed MFA codes count toward account
  lockout; all MFA events write audit records.
- Added login two-factor UI, settings MFA enrollment/disable/recovery-code UI,
  and a Playwright auth-security spec for the challenge step.
- Updated API, security, architecture, database design, traceability, known
  issues, and testing docs.

### Decisions

- MFA secrets are stored AES-256-GCM encrypted with `ENCRYPTION_KEY`; a pending
  enrollment expires after 10 minutes and only activates after a live TOTP code
  is confirmed.
- Recovery codes are returned once as plaintext, stored only as SHA-256 hashes,
  and consumed atomically; disable/regenerate require the current password plus
  a valid TOTP or recovery code.
- MFA is optional per user; tenant-enforced MFA policy is left as a future
  policy feature.

### Findings

- `pnpm --filter @hrms/api exec jest src/modules/auth --runInBand` passed:
  3 suites / 30 tests. Config/contracts builds and API/web typechecks passed.
- E2E suite was not re-run because local Postgres/Redis/API services were not
  running; full build/lint/test/E2E verification remains for the next QA pass.

### Next

- Implement KI-003 malware scanning/quarantine and KI-002 automated backup
  verification.
- Refresh README and final QA/test evidence; commit remaining changes, then push
  to `origin main`.

---

## 2026-12-31 — Malware Scanning and Quarantine (KI-003)

**State:** Implementation complete and unit-tested; documentation updated.

### Actions

- Added scanner configuration (`MALWARE_SCANNER` default `builtin`, ClamAV
  host/port/timeout, `MALWARE_SCAN_FAIL_CLOSED` default true) to config,
  `.env.example`, and Compose env.
- Added `DocumentStatus.QUARANTINED`, `DocumentScanStatus`, `scanStatus`,
  `scanDetail`, `scannedAt` and migration `20261231010000_document_malware_scan`;
  expanded shared document status/scan-status contracts and list filters.
- Implemented built-in heuristic scanner (EICAR, executable headers, PDF active
  content, OOXML macros), ClamAV INSTREAM client, and `MalwareScannerService`
  mode/fail-closed handling.
- Integrated scanning into upload: clean uploads stored normally; infected
  uploads stored under `quarantine/` as `QUARANTINED`/`INFECTED` with
  `document.quarantined` audit; fail-closed rejects unscannable uploads with
  `422 MALWARE_SCAN_FAILED`; downloads of quarantined files return `403
  DOCUMENT_QUARANTINED` without access logs.
- Added document scan status column/filter, quarantined download disablement,
  and toast handling in the web document library; added status badge tones.
- Updated API, security, architecture, database design, traceability, and known
  issues documentation.

### Decisions

- Scan synchronously during upload so no file is persisted without a recorded
  scan outcome; default to fail-closed.
- Quarantine files in private storage under a distinct prefix rather than
  deleting them immediately, preserving evidence for administrators while
  blocking downloads.
- Keep a zero-dependency built-in heuristic scanner for local/default
  deployments and support ClamAV via INSTREAM for stronger detection.

### Findings

- `pnpm --filter @hrms/api exec jest src/modules/documents --runInBand` passed:
  5 suites / 21 tests. Web utils Vitest passed (5 tests); API/web typecheck and
  Prisma validate passed.
- Live ClamAV daemon, malicious live upload, and MinIO quarantine layout were
  not exercised; E2E not re-run (local services not running).

### Next

- Implement KI-002 automated backup restore verification.
- Refresh README/final QA evidence and run full build/lint/test checks before
  pushing.

---

## 2026-12-31 — Automated Backup Restore Verification (KI-002)

**State:** Scripts and scheduled workflow implemented; syntax-checked; live
execution pending services/GitHub Actions.

### Actions

- Extended `infra/scripts/backup.sh` and `restore.sh` with `RUN_MODE=direct`
  support using `DIRECT_DATABASE_URL` (schema query stripped for libpq tools)
  alongside the existing Compose exec mode.
- Added `infra/scripts/verify-backup.sh`: selects the newest backup or an
  explicit dump, enforces `.sha256` verification by default, restores through
  `restore.sh` into a scratch database that must differ from the live DB, then
  asserts `_prisma_migrations`, six core tables, forced-RLS tables, and optional
  `VERIFY_MIN_TENANTS`; drops the scratch DB on exit unless `KEEP_VERIFY_DB=true`.
- Added `.github/workflows/backup-verify.yml` (daily 03:30 UTC + manual
  dispatch): PostgreSQL 17 service, migrations, demo seed, then containerized
  direct-mode backup and verification drill requiring ≥1 tenant.
- Updated deployment guide configuration table with MFA/malware/lockout vars,
  documented verification usage, and resolved KI-002 in known issues.

### Decisions

- Keep verification reusable by delegating restore to `restore.sh` and guarding
  both scripts against touching the live/maintenance database.
- Run the verification script against an ephemeral seeded PostgreSQL 17 service
  in CI using the official `postgres:17` container tools, avoiding host client
  version drift.

### Findings

- `bash -n` passed for all three scripts; workflow YAML parses successfully.
- Live Docker/PostgreSQL services were not running in this environment, so the
  automated drill and GitHub Actions workflow were not executed here.

### Next

- Refresh README/project audit/QA and completion reports with MFA, malware
  scanning, and backup verification status.
- Run full build/lint/typecheck/unit verification, update final test evidence,
  and push the 53-commit history to `origin main`.

---

## 2026-12-31 — Final Verification and Documentation Refresh

**State:** MFA, malware scanning, backup verification, and documentation
updates committed; ready to push to `origin main`.

### Actions

- Ran full local quality gates: `pnpm build`, `pnpm lint`, `pnpm typecheck`,
  `pnpm test`, Prisma validate, `docker compose config -q`, and `bash -n` on
  backup/restore/verify scripts.
- Refreshed `README.md`, `docs/PROJECT_AUDIT.md`, `docs/FINAL_QA_REPORT.md`,
  `docs/FINAL_COMPLETION_REPORT.md`, `docs/TESTING.md`, `docs/KNOWN_ISSUES.md`,
  `docs/DEPLOYMENT.md`, `docs/REQUIREMENTS_TRACEABILITY.md`, and this log.

### Findings

- Build 4/4, lint 6/6, typecheck 6/6, API tests 17 suites/102 tests, web tests
  4 files/15 tests (117 total), Prisma schema valid, Compose config valid, and
  script syntax checks passed on 2026-12-31.
- Playwright E2E was not re-run (no local services running); baseline 7/7
  remains from 2026-12-29, with the MFA challenge spec added but unexecuted.
- Automated backup verification script/workflow and live ClamAV/MinIO scanner
  checks are pending execution against running services/GitHub Actions.

### Next

- Push `main` to `origin` and monitor GitHub Actions CI (quality, E2E, Docker,
  security, backup verification).
- Address remaining tracked items: SRS mapping, expanded integration/security/
  concurrency suites, external monitoring/alerting/log shipping, PDF/XLSX
  exports, tenant-enforced MFA policy, and staging restore drill.


---

## 2027-01-01 — Reporting, Session, Access, and Test Hardening Pass

**State:** 77-commit hardening pass complete; full local build/lint/typecheck/unit
verification passing; ready to push to `origin main`.

### Actions

- Added zero-dependency PDF, XLSX, and ZIP writers; payslip PDF download
  endpoint/UI; stored and inline report JSON/CSV/XLSX/PDF exports/downloads;
  offboarding report type/aggregation/scope tests; web report downloads.
- Added automatic onboarding provisioning on direct employee creation (shared
  helper used by recruitment hiring); configurable statutory final-settlement
  estimate (leave encashment/gratuity policy in payroll rules, offboarding
  payload/UI, calculator tests); payroll rule editing UI.
- Added active-session listing, individual revocation, and revoke-all-other-
  sessions endpoints (`GET /auth/sessions`, `DELETE /auth/sessions/:id`,
  `DELETE /auth/sessions`) with settings UI; tenant `features.requireMfa`
  enforcement and disenrollment guard (`MFA_REQUIRED_BY_TENANT`); auth tests.
- Added `@RequireAnyPermission`/`PermissionGuard` any-of support and route-level
  attendance/leave read guards; access data-scope, route permission metadata,
  notifications, and settings unit suites.
- Accessibility/UI hardening: skip link, keyboard-activatable table rows, mobile
  navigation semantics/Escape dismissal, ARIA-linked form errors, live-region
  loading/error states; added 13 UI test files (17 web files/59 tests total).
- Refreshed README, project audit, QA/completion reports, testing/security/API/
  traceability docs, and `KNOWN_ISSUES.md` (KI-008/009/010/016 resolved).

### Decisions

- Kept PDF/XLSX/ZIP writers zero-dependency and report generation synchronous
  within existing request/export paths; stored artifacts reuse existing export
  metadata flow.
- Kept the statutory final-settlement estimate advisory/configurable until an
  authoritative SRS validates formulas; manual linked adjustments remain.
- Kept `GET /employees/me` as authenticated self-service without permission
  metadata; all other module route handlers declare permission metadata.
- Focused new automated coverage on unit/component boundaries and route metadata;
  live service/E2E drills remain pending running PostgreSQL/Redis/API services.

### Findings

- 2027-01-01 verification: `pnpm build` 4/4, `pnpm lint` 6/6,
  `pnpm typecheck` 6/6, API Jest 31 suites/202 tests, web Vitest 17 files/59
  tests (261 total), `prisma validate`, and `docker compose config -q` passed.
- Fixed a Next lint violation in the button composition test anchor target.
- Playwright E2E baseline 7/7 remains from 2026-12-29; the MFA challenge UI spec
  and live service checks were not re-run (services not running).
- Commits dated 2027-01-01 total **77**.

### Next

- Push `main` to `origin` and monitor CI (quality, E2E, Docker, security,
  backup verification).
- Address remaining tracked items: KI-001 SRS mapping, KI-004 expanded
  integration/authorization/concurrency/E2E suites and coverage gates, KI-006
  external monitoring/alerting/log shipping, KI-012 axe/role UI review, and
  staging-scale restore/deployment validation.
- Validate default statutory final-settlement formulas against the SRS when
  supplied.


## 2027-01-02 — Backup CI Fix and Service Coverage Expansion

**State:** 23-commit pass complete; full local build/lint/typecheck/unit
verification passing; ready to push to `origin main`.

### Actions

- Diagnosed failed GitHub Actions run `53286227261` (Backup verification):
  `apps/api/prisma/seed.ts` imported `@hrms/contracts` before the workflow built
  it. Added a `pnpm --filter @hrms/contracts build` step and captured
  `backup-verification.log` as an always-uploaded artifact with `pipefail`.
- Added 18 test commits (19 suites / 131 tests) covering health probes, audit
  queries/hash chain, attendance check-in/adjustments, leave config/requests/
  decisions, employee lifecycle/offboarding, organization structure/calendar,
  outbox relay, queue config, email processor, queue producer, training,
  performance, and recruitment through hiring.
- Refreshed testing, known-issues, README, audit, QA, completion, traceability,
  and security documentation for the new coverage and backup workflow status.
- Commits dated 2027-01-02 total **23** (2 CI fixes, 18 test commits, 3 docs).

### Decisions

- Kept the backup workflow change minimal: build shared contracts in CI, retain
  the verification log as an artifact, and keep failure detection via
  `set -o pipefail`.
- Kept all new tests at service/worker unit boundaries with mocked Prisma,
  queues, and dependencies; no production code behavior changed in this pass.
- Documented workflow success as pending re-dispatch rather than claiming a
  GitHub Actions pass before pushing.

### Findings

- 2027-01-02 verification: `pnpm build` 4/4, `pnpm lint` 6/6,
  `pnpm typecheck` 6/6, API Jest 50 suites/333 tests, web Vitest 17 files/59
  tests (**392 total**) passed.
- The failed backup run reached `Seed demo tenant`; contract build ordering was
  the blocking defect. Artifact retention now makes future failures diagnosable.
- No production code regressions or new tracked issues resulted from the test
  expansion; E2E/live-service checks remain unrun because services were not up.

### Next

- Push `main` to `origin`, dispatch `.github/workflows/backup-verify.yml`, and
  confirm the seeded drill passes with its log artifact.
- Continue remaining tracked work: KI-001 SRS mapping, KI-004 integration/
  authorization/concurrency/E2E coverage and coverage gates, KI-006 external
  monitoring/alerting, KI-012 axe/role UI review, and staging-scale restore.
