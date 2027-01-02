# Testing and QA Evidence

**Last executed:** 2027-01-02 full local quality run (`pnpm build` 4/4,
`pnpm lint` 6/6, `pnpm typecheck` 6/6, `pnpm test` API 50 suites/333 tests +
web 17 files/59 tests = 392 total). E2E and live-service checks were not re-run
because local Postgres/Redis/API services were not running; the latest E2E run
remains 2026-12-29 (7/7). Environment/tooling: Node 26.10.0, pnpm 10.34.10.
Prior 2027-01-01, OFF-003 final-settlement, OFF-002 exit-interviews, 2026-12-27
hardening, and 2026-12-26 baseline QA rows are retained as historical evidence.

## Automated suites

| Command | Scope | Result |
|---|---|---|
| `pnpm build` | Turborepo build: config/contracts packages, NestJS API/worker, Next.js web | Passed, 4/4 tasks on 2027-01-02 (web build includes proxy/dynamic rendering) |
| `pnpm lint` | TypeScript compiler checks for API/packages, ESLint for web | Passed, 6/6 tasks on 2027-01-02 |
| `pnpm typecheck` | Same TypeScript/ESLint gates in dedicated task | Passed, 6/6 tasks on 2027-01-02 |
| `pnpm test` | Jest API + Vitest web | Passed on 2027-01-02: API 50 suites / 333 tests, web 17 files / 59 tests (392 total) |
| `pnpm test:e2e` | Playwright Chromium against built API + web (`E2E_PORT=3217`) | Passed on 2026-12-29: 7/7 tests (`smoke.spec.ts` 4 + `offboarding.spec.ts` 2 + `auth-security.spec.ts` 1); MFA challenge test added 2026-12-31 and not yet executed |
| MFA/auth unit suite | `pnpm --filter @hrms/api exec jest src/modules/auth --runInBand` | Passed 2027-01-01: 3 suites / 41 tests (`auth.service.spec.ts` incl. session list/revoke/sign-out-all, `mfa.service.spec.ts` tenant policy, `totp.spec.ts`) |
| Documents malware scan unit suite | `pnpm --filter @hrms/api exec jest src/modules/documents --runInBand` | Passed 2026-12-31: 5 suites / 21 tests (file validation 2, heuristics 5, ClamAV client 4, scanner service 4, documents service 6) |
| Web utils | `pnpm --filter @hrms/web exec vitest run src/lib/utils.test.ts` | Passed 2026-12-31: 5 tests including scan/status badge tones |
| MFA/malware typechecks | config/contracts build then `pnpm --filter @hrms/api typecheck`, `pnpm --filter @hrms/web typecheck` | Passed 2027-01-01 |
| `pnpm --filter @hrms/api exec prisma validate` | Prisma schema validation | Passed (`The schema is valid`) 2027-01-01 |
| Fresh migration deploy | Six migrations now present | Passed with four migrations through `20261229000000_auth_login_security` on 2026-12-29; MFA (`20261231000000_mfa`) and document malware scan (`20261231010000_document_malware_scan`) migrations added 2026-12-31 and not yet deployed to a scratch DB (prior 3-migration off003 scratch pass on 2026-12-28) |
| `pnpm audit --prod --audit-level high` | Production dependency tree | Passed: no known vulnerabilities (2026-12-27 re-run after adding `prom-client`/`cron`) |
| `docker compose config -q` | Compose configuration validation | Passed 2027-01-01 |
| `restore.sh` drill | Backup/restore into `hrms_restore_test` | Passed: tenants=38, prisma_migrations=1 (2026-12-26 baseline; re-run at staging) |
| Backup verification scripts | `bash -n infra/scripts/backup.sh infra/scripts/restore.sh infra/scripts/verify-backup.sh` | Passed syntax check 2026-12-31; `.github/workflows/backup-verify.yml` now builds `@hrms/contracts` before seeding and uploads `backup-verification.log` (2027-01-02 fix for failed run 53286227261; seeded workflow re-dispatch pending push) |
| Health probe smoke | `/health/live`, `/health/ready`, `/api/v1/health`, `/api/v1/health/live`, `/api/v1/health/ready` | Passed: all HTTP 200 (DB/Redis up) (2026-12-26 baseline; `/health/ready` re-checked 200 on 2026-12-27) |
| Live upload signature smoke | Spoofed `.pdf` vs valid `%PDF-1.4` upload | Spoofed → `400 FILE_SIGNATURE_INVALID`; valid → `201` (2026-12-26 baseline) |
| Worker smoke | `timeout 8s pnpm --filter @hrms/api start:worker` | Booted; relayed queued outbox events and logged invitation email via log transport; stopped by timeout (SIGTERM) (2026-12-26 baseline) |
| Scheduled jobs smoke | `timeout 20s env SCHEDULED_JOBS_ENABLED=false SCHEDULED_JOBS_RUN_ON_BOOT=true DOCUMENT_RETENTION_DAYS=0 node dist/worker.js`; 6s cron-registration smoke with `SCHEDULED_JOBS_ENABLED=true` | All four jobs ran across 38 tenants, 0 lock skips/failures: leave accrual examined 288/changed 254; carryover expiry 0/0; absence detection 0/0; retention 0/0. Immediate repeat: leave accrual examined 288/changed 0 (idempotent). Enabling crons registered all 4 jobs with defaults and graceful SIGTERM shutdown. |
| Metrics endpoint smoke | `/metrics` without/mistyped/valid bearer; scrape twice | `401` without/wrong token; `200` with valid token showing `http_requests_total`, histogram, `hrms_db_up=1`, `hrms_redis_up=1`; `/metrics` excluded from HTTP request metrics |
| CSP/header smoke | `GET /login` headers + HTML nonce inspection | CSP includes nonce + `'strict-dynamic'`, no `'unsafe-eval'`; all 18 script tags carry matching nonce; static security headers present; Playwright asserts this |
| Plan-limit live check | Throwaway QA tenant + temporary plan (`employeeLimit=1`, `seats=1`) | `POST /employees` → `409 PLAN_EMPLOYEE_LIMIT_EXCEEDED`; `POST /invitations` → `409 PLAN_SEAT_LIMIT_EXCEEDED`; after restoring plan → employee `201`; temp plan removed |
| Auth login-security live check | Fresh QA tenant register; unverified login; resend; old-token verify; four wrong passwords + fifth + locked correct login; verify new token; verified login; DB state; audit rows; demo logout; verified resend; unknown login | Register `201`; unverified login `403 EMAIL_NOT_VERIFIED`; resend `200` with fresh dev token; old token `400 INVALID_TOKEN`; wrong attempts 1–4 `401 INVALID_CREDENTIALS`; fifth and subsequent correct login `429 ACCOUNT_LOCKED`; new-token verify `200`; login `200` with access token; DB `emailVerifiedAt` set, `failedLoginAttempts=0`, `lockedUntil=NULL`; audit `auth.verification_requested` + `auth.email_verified`; demo logout with CSRF `200 {loggedOut:true}`; verified-account resend `200 {sent:true}`; unknown login `401 INVALID_CREDENTIALS`; QA tenant/user cleaned up |
| Offboarding exit-interview live check | Demo HR login; invalid date; `PUT /offboarding/instances/:id/exit-interview` create/update; detail/list; audit rows; `hrms_app` RLS query | Invalid date → `400 VALIDATION_ERROR`; create/update → `200` with same exit-interview id, interviewer `Hannah Reyes`, responses updated, list summary present; audit emitted `recorded` + `updated`; cross-tenant RLS count `0` |
| Offboarding final-settlement live check | Payroll-officer login/permissions; HR GET denial; `GET/POST/DELETE /offboarding/instances/:id/final-settlement`; run calculate/reset; audit; SQL FK/RLS probes | Payroll officer has `onboarding:read` + `payroll:manage`; HR GET → `403 MISSING_PERMISSION`; linked `321.45` addition created (`201`, `offboardingId` persisted), calculated run included it (`totalGross 648321.45`), delete reset run to `DRAFT`/zero totals; create/delete audit rows include `offboardingId`; FK delete probe set `offboardingId` NULL; `hrms_app` own-tenant count `1`, other-tenant count `0` |
| Docker API image | `docker build -f infra/docker/api.Dockerfile -t hrms-api:local .` | Built successfully; runtime user `node` (2026-12-26 baseline; rebuild at release) |
| Docker web image | `docker build -f infra/docker/web.Dockerfile -t hrms-web:local .` | Built successfully; runtime user `node`, workdir `/app/apps/web` (2026-12-26 baseline; rebuild at release) |

### Unit tests

- `apps/api/src/modules/documents/malware/heuristic-scanner.spec.ts` (5 tests) —
  clean documents, EICAR, ELF/PE/Mach-O headers, PDF active content, OOXML VBA
  macros.
- `apps/api/src/modules/documents/malware/clamav-client.spec.ts` (4 tests) —
  INSTREAM framing against a mock TCP daemon, CLEAN/INFECTED parsing, malformed/
  oversized/premature-close failures, timeout and connection refusal.
- `apps/api/src/modules/documents/malware/malware-scanner.service.spec.ts`
  (4 tests) — default builtin mode, disabled/unknown fallback, fail-closed
  parsing, unreachable ClamAV failure.
- `apps/api/src/modules/documents/documents.service.spec.ts` (6 tests) — clean
  upload storage/audit, infected quarantine prefix + `QUARANTINED`/`INFECTED`
  + audit, fail-closed rejection without storage, fail-open `FAILED`, quarantined
  download block without access log, clean download with access log.
- `apps/api/src/modules/auth/totp.spec.ts` (5 tests) — base32 round-trip, RFC
  6238/4226 TOTP vectors, invalid base32 handling, and otpauth URI generation.
- `apps/api/src/modules/auth/mfa.service.spec.ts` (10 tests) — enrollment
  secret lifecycle, confirmation, recovery-code hashing/consumption, TOTP replay
  rejection, disable/regenerate password and second-factor checks.
- `apps/api/src/modules/auth/auth.service.spec.ts` (26 tests) — unverified-login
  denial, failed-attempt threshold lockout, active-lock rejection without
  password verification, lock-expiry attempt reset, successful-login reset,
  resend token invalidation/email/audit, generic resend responses for
  verified/unknown accounts, lockout clearing on email verification and password
  reset, MFA challenge issuance, TOTP/recovery verification, replay-step
  tracking, failed MFA lockout, expired challenge token rejection, and active
  session listing / individual revocation / revoke-all-other-sessions.
- `apps/api/src/modules/payroll/payroll.calculator.spec.ts` — Decimal payroll
  calculations, earnings/deductions, proration, overtime, tax policy, rounding.
- `apps/api/src/modules/documents/file-validation.spec.ts` — valid/invalid
  magic-byte signatures for PDF, PNG, JPEG, WebP, OOXML, text/CSV, and unknown
  MIME types.
- `apps/api/src/common/utils.spec.ts` — shared utility behavior.
- `apps/api/src/common/leave-balance.calculator.spec.ts` — accrual/entitlement,
  policy selection, carryover cap, initial balance, top-up, expiry boundary,
  available balance.
- `apps/api/src/common/timezone.spec.ts` — tenant-local calendar date, lookback
  day, and invalid-timezone fallback boundaries.
- `apps/api/src/modules/scheduled-jobs/scheduled-jobs.service.spec.ts` — accrual
  idempotency + monthly top-up, advisory lock skip, tenant failure isolation,
  absence detection filtering/notifications, retention opt-in/storage-failure
  behavior, tenant opt-out.
- `apps/api/src/modules/subscriptions/plan-limits.service.spec.ts` — employee
  and seat limit enforcement, no-subscription bypass, `FOR UPDATE` query usage.
- `apps/api/src/modules/metrics/metrics.controller.spec.ts` — disabled/missing
  token 404, bad bearer 401, Prometheus exposition with HTTP metrics and
  dependency gauges.
- `apps/api/src/modules/offboarding/offboarding.service.spec.ts` — exit-interview
  create/update upsert, audit before/after summaries, cancelled/missing instance
  errors, final-task clearance completion (`COMPLETED` + outbox event), and
  final-settlement eligibility/payload plus linked adjustment create/delete and
  locked/cancelled/validation errors.
- `apps/api/src/modules/payroll/payroll.service.spec.ts` — transactional
  adjustment helpers, linked `offboardingId` persistence, calculated-run reset,
  audit metadata, locked-run and offboarding-mismatch guards.
- `apps/api/src/common/access.service.spec.ts` (6 tests) — tenant/self/team/
  department/location data scopes, missing employee fallbacks, `assertVisible`
  forbidden behavior, and employee id filters.
- `apps/api/src/common/guards/route-permissions.spec.ts` (29 tests) — attendance
  and leave any-of permission metadata plus metadata coverage for every module
  route handler (with `employees.me` self-service exemption) and access member
  management.
- `apps/api/src/modules/notifications/notifications.service.spec.ts` (6 tests) —
  delivery preferences, in-app/email toggles, read ownership/idempotency,
  mark-all-read, recipient validation, and send audit counts.
- `apps/api/src/modules/settings/settings.service.spec.ts` (5 tests) — workspace
  defaults, missing/deleted tenant 404s, partial features/branding merge,
  currency normalization, and before/after audit.
- `apps/api/src/modules/offboarding/final-settlement.calculator.spec.ts` (6
  tests) — leave encashment, gratuity eligibility/policy switches, negative/
  unpaid balance exclusion, zero salary, and completed-service rounding.
- `apps/api/src/common/pdf/pdf-writer.spec.ts`,
  `src/common/export/zip-writer.spec.ts`, `xlsx-writer.spec.ts`,
  `src/modules/payroll/payslip-pdf.spec.ts`, `payroll-pdf.service.spec.ts`,
  `src/modules/reports/report-renderers.spec.ts`, `reports.service.spec.ts` —
  PDF/XLSX/ZIP artifacts, payslip PDFs, and all report types including
  offboarding scopes/aggregation.
- `apps/web/src/lib/security-headers.test.ts` — CSP dev/prod directives, API
  origin normalization, static headers/HSTS conditions.
- `apps/web/src/lib/api/client.test.ts`, `src/lib/download.test.ts`,
  `src/lib/utils.test.ts` plus 13 UI test files (button, badge, card, table,
  form fields, form dialog, confirm dialog, input, dialog, tabs, dropdown,
  misc) — API client refresh/error handling, blob download helper, formatting,
  and accessible/interactive component primitives (17 web files / 59 tests).
- Web test files are: `badge.test.tsx`, `button.test.tsx`, `card.test.tsx`,
  `confirm-dialog.test.tsx`, `dialog.test.tsx`, `dropdown-menu.test.tsx`,
  `form-dialog.test.ts`, `form-dialog.test.tsx`, `form-fields.test.tsx`,
  `input.test.tsx`, `misc.test.tsx`, `table.test.tsx`, `tabs.test.tsx`,
  `client.test.ts`, `download.test.ts`, `security-headers.test.ts`,
  `utils.test.ts`.

### 2027-01-02 added unit suites

- `health.service.spec.ts` + `health.controller.spec.ts` (2 suites / 7 tests) —
  liveness/readiness dependency checks, degraded state, and public/versioned
  probe routing.
- `audit-query.service.spec.ts` (1 suite / 6 tests) — query filters, actor
  enrichment, and hash-chain verification.
- `attendance.service.spec.ts` + `attendance-adjustments.service.spec.ts`
  (2 suites / 12 tests) — check-in/out, daily summaries, adjustment requests,
  decisions, and scoped lists.
- `leave-config.service.spec.ts`, `leave-request.service.spec.ts`,
  `leave-decision.service.spec.ts` (3 suites / 21 tests) — policy/type rules,
  working-day calculations, scoping, approvals, cancellations, and balances.
- `employees.service.spec.ts` + `employees-relations.service.spec.ts`
  (2 suites / 16 tests) — create/update validation and scoping, offboarding
  lifecycle, and sensitive records.
- `organization-structure.service.spec.ts` +
  `organization-calendar.service.spec.ts` (2 suites / 17 tests) — location and
  department hierarchy rules, positions, schedules, and holidays.
- `outbox-relay.service.spec.ts`, `queue.config.spec.ts`,
  `email-processor.service.spec.ts`, `queue-producer.service.spec.ts`
  (4 suites / 25 tests) — outbox claiming/publishing/retries, Redis/queue
  config parsing, email recipient/link resolution, idempotent enqueueing, and
  Redis health/shutdown behavior.
- `training.service.spec.ts` (1 suite / 9 tests) — courses, sessions,
  enrollments, certificates, capacity, and visibility.
- `performance.service.spec.ts` (1 suite / 8 tests) — cycles, goals, review
  workflows, transitions, scoping, and validation.
- `recruitment.service.spec.ts` (1 suite / 10 tests) — requisitions,
  applications, interviews, offers, decisions, and hiring/onboarding.
- Combined 2027-01-02 delta: **19 API suites / 131 tests**, bringing the API to
  **50 suites / 333 tests** and the workspace to **392 total tests**.

### E2E smoke (`apps/web/e2e/smoke.spec.ts`)

1. Owner logs in, reaches dashboard, navigates to Employees (`EMP-1001` visible)
   and Settings.
2. Invalid credentials show the generic form error.
3. Owner opens every module route (`/dashboard`, `/employees`, `/organization`,
   `/attendance`, `/leave`, `/payroll`, `/recruitment`, `/onboarding`,
   `/offboarding`, `/performance`, `/training`, `/documents`,
   `/notifications`, `/reports`, `/settings`) with no API 4xx/5xx responses.
4. `apps/web/e2e/offboarding.spec.ts` — owner opens the seeded offboarding
   checklist, records an exit interview, verifies the saved summary and list
   `Recorded` badge, then closes the dialog.
5. `apps/web/e2e/offboarding.spec.ts` — owner adds a linked final-settlement
   adjustment in the offboarding detail dialog, verifies the displayed row, then
   deletes it and confirms removal.
6. `apps/web/e2e/auth-security.spec.ts` — login page shows `EMAIL_NOT_VERIFIED`,
   exposes the resend-verification action, and confirms the generic success
   toast/call (API responses intercepted; backend behavior verified live).
7. `apps/web/e2e/auth-security.spec.ts` (added 2026-12-31, not yet executed) —
   MFA-enabled login response renders the two-factor challenge step and submits
   a verification code to `POST /auth/mfa/verify` (API responses intercepted).

## Manual functional QA (executed against live API on 2026-12-26)

Scripts were run against freshly registered tenants and the seeded `demo` tenant
via `http://localhost:4000/api/v1`; data persisted in PostgreSQL.

| Flow | Steps verified | Result |
|---|---|---|
| Registration/onboarding | Register company → tenant, owner employee (`EMP-0001`), roles, defaults, session; `GET /auth/me` | Passed |
| Login/permissions | Demo owner/admin/hr/payroll/recruiter/manager/employee logins; employee `MISSING_PERMISSION` on employees/audit/reports/payroll runs; `/employees/me` accessible | Passed |
| Employees | Create (`EMP-0002`), patch, emergency contact, encrypted bank account (last4), list | Passed |
| Attendance | Check-in, duplicate check-in → `409`, check-out, summaries | Passed |
| Leave | List types, balances; submit (2 days); approve; balance updated to used=2/available=19; overlapping prevented by DB constraint | Passed |
| Payroll | Salary assignment; period; run; calculate (`totalGross 5869.57`, `totalNet 4989.13`); submit; self-approval → `403 SEPARATION_OF_DUTIES`; admin invite + approval; owner finalize; 2 payslips issued | Passed |
| Documents | Multipart upload, metadata, download content round-trip, access log entry | Passed |
| Reports | Dashboard; all 8 report types; CSV export generate + download | Passed |
| Recruitment | Requisition, candidate, application, stage, interview + feedback, offer send/accept, hire → new employee (`EMP-0004`) | Passed |
| Onboarding/offboarding | Template instance with 4 tasks; task update; offboarding instance with task; exit interview create/update + audit; linked final-settlement adjustment create/calculate/delete | Passed |
| Performance | Cycle, goal + progress, self review submit + finalize | Passed |
| Training | Course, session, enrollment, completion, certificate issued | Passed |
| Invitations | Invite admin + hr_manager; accept token; invited user logs in with assigned role and employee record | Passed |
| Tenant isolation | Fresh tenant cross-reads of demo employee/document/leave → `404`; reports/dashboard scoped | Passed |
| Backup/restore | `backup.sh` custom-format dump + checksum; `restore.sh` into scratch DB; row counts verified | Passed |

### Negative/edge checks

- Unauthenticated requests to protected endpoints → `401`.
- Invalid login → `401 INVALID_CREDENTIALS` with generic message.
- Unverified login → `403 EMAIL_NOT_VERIFIED`; resend invalidates the prior
  unused token (`400 INVALID_TOKEN`); fifth failed attempt and locked login →
  `429 ACCOUNT_LOCKED`; verification clears lockout and allows login.
- Verified-account resend returns generic `200 {sent:true}`; unknown-account
  login remains generic `401 INVALID_CREDENTIALS`.
- Duplicate attendance active session → `409 ACTIVE_ATTENDANCE_EXISTS`.
- Payroll run duplicate active period / invalid transitions guarded by state
  machine (covered by service checks; not all branches have automated tests).
- Cross-tenant object access → `404`.
- Malformed payroll period payload → `400 VALIDATION_ERROR` with field errors.
- Gitleaks scan (`zricethezav/gitleaks:v8.28.0`, `.gitleaks.toml`) → no leaks in
  6 commits / 2.36 MB scanned; working-tree scan also clean after allowlisting
  CI fixture placeholder values and generated `.next` build output.
- Dependency overrides verified with `pnpm audit --prod --audit-level high` →
  no known vulnerabilities.

## Known testing gaps / limitations

- The automated integration, authorization-matrix, tenant-isolation, and
  concurrency test suites described in the architecture are **not** present as
  committed Jest/Supertest specs; the flows above were executed manually with
  scripts (not checked into the repository). New scheduled-job/plan-limit/metrics
  tests use Prisma mocks/unit fakes rather than a live database suite. See
  `KNOWN_ISSUES.md`.
- Malware scanning has unit coverage only; no live upload of a malicious sample
  or live ClamAV daemon run was performed, and quarantine storage layout was
  not exercised against MinIO.
- Automated backup verification (`verify-backup.sh` + scheduled workflow) has
  syntax-check coverage but has not yet been executed against a running
  PostgreSQL instance in this pass.
- Only 7 Playwright tests (4 smoke + 2 offboarding + 1 auth-security) cover a
  subset of the 22 required E2E workflows; the remaining workflows were
  exercised at API level. The auth-security UI test intercepts API responses;
  backend lockout/verification/resend behavior was verified live. CSP is
  asserted on `/login`; browser console CSP-violation collection across every
  page is not automated.
- Scheduled jobs unit tests cover per-tenant lock skipping, accrual idempotency,
  absence filtering/notifications, and retention failure handling; the live
  worker smoke ran against local existing data where absence detection examined
  0 rows (Saturday) and retention was disabled, so those production rows were
  not exercised live.
- Plan-limit live checks used a temporary plan and fresh QA tenant; billing
  plan-change UI and concurrency under simultaneous requests were not stress
  tested.
- Metrics scrape and dependency-gauge assertions ran locally; no external
  Prometheus scrape, alerting rules, or outage failure injection for gauges
  returning 0 was executed.
- No malware-scan, failure-injection (Redis/storage outage), load/performance, or
  accessibility (axe) tests were executed.
- Coverage thresholds (≥85% overall / ≥95% critical paths) are not configured
  and not measured.
- No committed DB integration test setup for CI; CI runs unit/lint/build and may
  exceed the documented test counts above once expanded.
- Worker smoke verified outbox relay and log-transport email; actual SMTP
  delivery/retry failure modes were not tested.
- Full Compose runtime stack was not started; deployment verification remains a
  staging/CI step.
- The seed's `demo` password and local-only credentials are test data only.

## Reproducing locally

```bash
docker compose up -d postgres redis
pnpm install --frozen-lockfile
pnpm --filter @hrms/api db:generate
pnpm db:migrate
pnpm db:seed
pnpm build
pnpm test
pnpm lint
pnpm typecheck
pnpm test:e2e
```

For the full container stack: `docker compose up -d --build` (API, worker, web,
Caddy on `http://localhost:8080`, MinIO, Mailpit, PostgreSQL, Redis).
