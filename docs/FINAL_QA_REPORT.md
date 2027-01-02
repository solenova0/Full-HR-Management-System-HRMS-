# Final QA and Release Audit Report

**Audit date:** 2026-12-26
**Latest addendum:** 2027-01-02 (backup verification CI fix and 19-suite/131-test
service/worker coverage expansion; see updated sections 4–9 below)
**Auditor:** Independent QA/security review pass executed in the repository
**Release candidate:** `main` through the 2027-01-02 commits (MFA, document
malware scanning, backup verification fix, PDF/XLSX exports, statutory final
settlement, session management, offboarding report, accessibility/test pass)
**Verdict:** **Conditionally ready for non-production/staging validation.**
No Critical or High severity application defects were found in the executed
checks. Medium/low limitations remain and are listed below; the release should
not be declared production-ready until the SRS is supplied, required automated
integration/security suites are expanded, and a staging deployment/backup drill
is completed.

---

## 1. Inventory

- Monorepo applications: `apps/api` (NestJS modular monolith + worker entry),
  `apps/web` (Next.js App Router), `packages/contracts` (Zod DTOs/permissions),
  `packages/config` (shared runtime constants).
- Backend modules (20 directories): auth, access, health, organization,
  employees, documents, attendance, leave, payroll, recruitment, onboarding,
  offboarding, performance, training, notifications, settings, subscriptions
  (billing controller), reports, audit, workers.
- API surface: **216 route decorators** across controllers (including health
  aliases), documented in `docs/API_DOCUMENTATION.md`; Swagger mounted at
  `/api/docs`.
- Prisma schema: **72 models**, **53 enums**, forced RLS and composite
  tenant-safe keys in the initial migration.
- Web: **25 route pages** (auth/tenant-selection pages + 16 authenticated
  module pages), shared API client, auth session provider, reusable UI
  primitives, React Query hooks.
- Background workers: outbox relay, email processor, event processor, payroll/
  reports/notifications queue definitions; `start:worker` entrypoint.
- Integrations: PostgreSQL 17, Redis 7/BullMQ, S3-compatible storage (MinIO),
  SMTP/Mailpit/log transport.
- Infra delivered in this pass: multi-stage API/web Dockerfiles, full Compose
  stack, Caddyfile, backup/restore scripts, `.dockerignore`, CI/Docker/security
  GitHub workflows.
- Docs: API, security, testing, deployment, known issues, QA report, completion
  report, updated README/audit/log/traceability.

## 2. Functional verification (live API + database)

Executed against the running API on `localhost:4000` using seeded `demo` and
freshly registered tenants. Full command/result details are in `TESTING.md`.

Verified: registration and owner bootstrap; login (including invalid
credentials); role/permission restrictions; employee create/update, emergency
contact, bank account; document multipart upload/download/access log; attendance
check-in/out and duplicate rejection; leave types/balances/request/approval/
ledger update; payroll assignment/period/run/calculate/submit/approval
(separation-of-duties enforced)/finalize/payslips; all 8 report types plus CSV
export/download; recruitment requisition→candidate→application→interview/
feedback→offer→send→accept→hire; onboarding/offboarding templates/instances/
tasks; performance cycle/goal/review submit/finalize; training course/session/
enroll/complete/certificate; invitations/acceptance/login; billing plans/
subscription; health endpoints; backup and restore.

## 3. Negative, isolation, and concurrency testing

- Unauthenticated protected route → `401`.
- Employee `MISSING_PERMISSION` on employee list/detail, audit logs, payroll
  runs, dashboard; self-service endpoints accessible. Manager scoped similarly
  for sensitive routes.
- Fresh tenant cross-reads of demo employee/document/leave request → `404`;
  tenant reports/dashboard isolated.
- Payroll self-approval → `403 SEPARATION_OF_DUTIES`.
- Duplicate attendance active session → `409 ACTIVE_ATTENDANCE_EXISTS`.
- Leave overlap prevented by database exclusion constraint (`LEAVE_OVERLAP`).
- Invalid payroll period payload → `400 VALIDATION_ERROR` with field details.
- Document upload now verifies magic bytes; spoofed types rejected by
  `FILE_SIGNATURE_INVALID` (unit-tested; see Findings).
- Concurrency: DB unique/partial indexes protect duplicate active attendance,
  active payroll run per period, salary assignment overlap, and leave overlap;
  no high-volume concurrency stress suite was executed (limitation).

## 4. Automated tests (executed)

Latest executed results (2027-01-02 unless noted):

| Suite | Command | Result |
|---|---|---|
| Build | `pnpm build` | 4/4 tasks passed 2027-01-02 |
| Lint | `pnpm lint` | 6/6 tasks passed 2027-01-02 |
| Typecheck | `pnpm typecheck` | 6/6 tasks passed 2027-01-02 |
| Unit | `pnpm test` | API 50 suites / 333 tests, web 17 files / 59 tests (392 total) passed 2027-01-02; baseline 2026-12-29 counted 77 |
| E2E | `pnpm test:e2e` | 7/7 passed 2026-12-29 (smoke/offboarding/auth-security); MFA challenge UI spec added 2026-12-31, not yet executed (services not running) |
| Schema | `prisma validate` | Valid 2027-01-01 (`DocumentScanStatus`/quarantine/MFA schema) |
| Migrations | Fresh deploy | Four migrations deployed to scratch DB 2026-12-29; MFA (`20261231000000_mfa`) and malware (`20261231010000_document_malware_scan`) added 2026-12-31, fresh-deploy pending |
| Backup verification | `bash -n infra/scripts/*.sh`; `verify-backup.sh`; workflow | Script syntax passed 2026-12-31; manual `backup.sh`+`restore.sh` drill restored 38 tenants / 1 migration on 2026-12-26; 2027-01-02 fixed failed run 53286227261 (contracts build + log artifact); re-dispatch pending |
| Audit | `pnpm audit --prod --audit-level high` | No known vulnerabilities (last run 2026-12-27) |
| Secret scan | Gitleaks v8.28.0 with `.gitleaks.toml` | No leaks (last run 2026-12-26; rerun before release) |
| Compose | `docker compose config -q` | Valid (re-checked 2027-01-01; not rerun 2027-01-02) |
| API image | `docker build -f infra/docker/api.Dockerfile -t hrms-api:local .` | Built; non-root `node` (2026-12-26 baseline; rebuild at release) |
| Web image | `docker build -f infra/docker/web.Dockerfile -t hrms-web:local .` | Built; non-root `node` (2026-12-26 baseline; rebuild at release) |

## 5. Defects found and resolved in this pass

| ID | Severity | Finding | Resolution |
|---|---|---|---|
| QA-FIX-01 | Medium | Upload validation checked declared MIME/size but not file content; a renamed/spoofed file of an allowed MIME could pass. | Added `file-validation.ts` magic-byte checks (PDF/PNG/JPEG/WebP/OOXML/text/CSV) wired into `documents.service.upload`, plus 9 unit tests (`file-validation.spec.ts`). |
| QA-FIX-02 | Low | Health controller only exposed `/health`; liveness/readiness probes expected by container/CI workflows were absent. Final smoke also caught Nest global-prefix exclusions applying only to the base route, putting probes at `/api/v1/health/*` plus a double-prefixed alias. | Added `/health/live` and `/health/ready` (and `/api/v1` aliases) and per-route prefix exclusions in `main.ts`; readiness returns 503 when DB is unavailable. Final smoke returned 200 for `/health/live`, `/health/ready`, `/api/v1/health/live`, `/api/v1/health/ready`, and `/api/v1/health`. |
| QA-FIX-03 | Medium | `pnpm audit` reported high advisories in transitive build/runtime packages (`deepmerge-ts`, `effect`, `parse5`). | Added `pnpm.overrides` to patched versions; `pnpm audit --prod --audit-level high` is clean and build/tests still pass. |
| QA-FIX-04 | Medium | Deployment artifacts listed in requirements were missing (Dockerfiles, full Compose services, Caddy, CI, backup/restore). | Added `infra/docker/*.Dockerfile`, full `docker-compose.yml`, `infra/caddy/Caddyfile`, `infra/scripts/backup.sh`/`restore.sh`, GitHub workflows, `.dockerignore`, `.gitleaks.toml`; verified Compose config and backup/restore. |
| QA-FIX-05 | Low | `docs/` lacked required API/security/testing/deployment/QA/completion documents and stale status docs contradicted the implemented repo. | Added the missing documents and refreshed README/audit/log/traceability. |

### 5a. Post-audit enhancements (2026-12-27 to 2026-12-31)

- **2026-12-27:** worker scheduled jobs (leave accrual, carryover expiry,
  absence detection, document retention), plan seat/employee limit enforcement,
  token-protected Prometheus `/metrics`, nonce-based CSP/security headers.
- **2026-12-28:** exit-interview records, clearance completion, and manual
  final-settlement payroll adjustments linked via `payroll_adjustments`.
- **2026-12-29:** email-verification enforcement at login, per-account lockout,
  resend verification, additional unit/E2E evidence.
- **2026-12-31:** optional TOTP MFA (encrypted secrets, replay protection,
  hashed recovery codes, login challenge, settings UI, audits); synchronous
  malware scanning/quarantine (built-in heuristics + ClamAV client, fail-closed
  default, download blocking, scan status UI); automated backup restore
  verification script and scheduled workflow; documentation/evidence refresh.
- **2027-01-01:** payslip PDFs (`GET /payroll/payslips/:id/pdf`), report
  JSON/CSV/XLSX/PDF exports and inline downloads, offboarding report, automatic
  onboarding provisioning on direct employee creation, configurable statutory
  final-settlement estimate and payroll-rule editing, active-session listing /
  individual revocation / sign out all other sessions, tenant MFA policy made
  effective, route-level `@RequireAnyPermission` for attendance/leave, UI
  accessibility fixes, and expanded tests. New unit/component coverage brings
  totals to API 31 suites/202 tests and web 17 files/59 tests (261 total).
- **2027-01-02:** fixed `.github/workflows/backup-verify.yml` to build
  `@hrms/contracts` before seeding (failed run 53286227261 reached
  `Seed demo tenant`) and to capture `backup-verification.log` as an artifact;
  added 19 API service/worker suites / 131 tests across health, audit,
  attendance, leave, employees, organization, workers, training, performance,
  and recruitment, bringing totals to API 50 suites/333 tests and web 17 files/
  59 tests (**392 total**).
- Prior new unit coverage: auth 3 suites/30 tests, documents 5 suites/21 tests;
  web utility status-tone assertions (117 tests at 2026-12-31).

## 6. Findings by severity (open)

**Critical:** None found.
**High:** None found in executed checks.
**Medium (original findings and current status):**
- M-01 Requirements baseline: SRS not supplied (`GOV-001` blocked); SRS-specific
  rules cannot be verified. **Open (external dependency).**
- M-02 Missing automated integration/authorization/tenant-isolation/concurrency/
  failure-injection/load suites and coverage enforcement; QA flows are manual.
  **Open (KI-004).**
- M-03 Missing scheduled jobs and backup verification. **Resolved:** scheduled
  jobs delivered 2026-12-27 (KI-002 narrowed); automated backup verification
  script/workflow delivered 2026-12-31 (KI-002 resolved with residual notes).
- M-04 No malware/antivirus scanning for uploaded documents. **Resolved:** built-in
  heuristics + optional ClamAV, quarantine storage/download blocking, fail-closed
  default, unit tests (KI-003 resolved with residual notes).
- M-05 Production hardening gaps: no CSP, MFA, account lockout, login email
  verification. **Resolved:** CSP/headers 2026-12-27, email verification and
  lockout 2026-12-29, TOTP MFA 2026-12-31, tenant MFA policy and session
  management 2027-01-01 (KI-005 resolved with residual notes).
- M-06 No `/metrics`/alerting/log shipping bundled. **Narrowed:** token-protected
  `/metrics` implemented 2026-12-27; external Prometheus/Grafana/alerting and
  log shipping remain operational tasks (KI-006). Dev-only transitive advisories
  remain (KI-007).
- M-07 Images built locally as non-root `node`; full Compose runtime, registry
  pushes, CI execution, and staging/production deployment not performed.
  **Narrowed:** backup-verification workflow added 2026-12-31 and fixed
  2027-01-02 (contracts build + log artifact); all workflows and full stack
  still not executed in GitHub/staging.

**Low:** PDF payslips (KI-008), XLSX/PDF report exports (KI-009), auto-onboarding
on direct employee creation and statutory final-settlement estimate (KI-010),
and service-level permission checks (KI-016) were **resolved 2027-01-01**
(residual notes remain in `KNOWN_ISSUES.md`). Incomplete UI accessibility/
role-polish tests (KI-012, now narrowed with 59 web tests/accessibility fixes),
floating image tags and local default credentials in Compose (KI-014) remain
open. Exit interviews/final settlement, scheduled jobs, seat limit enforcement,
and tenant-enforced MFA are no longer open gaps.

**Informational:** Local QA created extra test tenants in the development
database; demo seed password is local-only; some API list responses are
paginated wrappers while some sub-resource lists are plain arrays per endpoint
contract.

## 7. Production audit

- **Build:** `pnpm build` passes for API/worker/web and packages; multi-stage API Docker image (`hrms-api:local`) built successfully as non-root `node`.
- **Runtime probes:** `/health/live` and `/health/ready` returned 200 at root and `/api/v1` after restart; worker booted and processed queued outbox/email jobs in smoke.
- **Migrations:** `prisma migrate deploy` applied (1 migration, no pending);
  `prisma validate` passes; migration job defined in Compose/CI.
- **Configuration:** `.env.example` covers all referenced variables; no secrets
  committed; Gitleaks clean; production seed guarded.
- **Auth/authz:** Argon2id, JWT access, rotating refresh with CSRF, RBAC,
  scopes, separation of duties; negative checks passed (section 3); email
  verification/lockout and TOTP MFA added; tenant MFA policy and session
  management added 2027-01-01 (live MFA enrollment pending services).
- **Tenant isolation:** forced RLS + composite keys + tenant-local context;
  live cross-tenant reads returned 404.
- **Storage:** private local/S3 drivers, magic-byte checks, access logs;
  MinIO initialized in Compose; malware scanning/quarantine implemented with
  unit coverage (live ClamAV/MinIO quarantine drill pending).
- **Logging/monitoring:** request IDs and audit logging present; metrics/alert
  stack absent (M-06).
- **Backup/restore:** manual script drill passed into scratch DB; automated
  `verify-backup.sh` + scheduled CI workflow added 2026-12-31; failed run
  53286227261 fixed 2027-01-02 (build contracts before seed, retain log
  artifact); re-dispatch and production-sized drill still required.
- **Docker:** Compose configuration valid; API (`hrms-api:local`) and web
  (`hrms-web:local`) images built successfully from multi-stage Dockerfiles
  with non-root `node` runtime and healthchecks. Full Compose stack was not
  launched and no live production/staging environment was available to test.

## 8. Limitations / not tested

- No SRS acceptance criteria available.
- No managed PostgreSQL/Redis/S3/SMTP production services or TLS DNS domain were
  available; TLS/Caddy certificate issuance and managed-service behavior were
  not exercised.
- No browser accessibility (axe) or cross-browser matrix; only Chromium E2E.
- No load/performance benchmarks, chaos/failure-injection tests, live ClamAV
  daemon test, live MFA enrollment/disable test, or execution of the automated
  backup verification workflow in this environment.
- No mobile/native client (web-responsive only).

## 9. Release recommendation

The implemented HRMS is functionally operational with strong tenant isolation
and authentication controls, passing builds/unit/E2E checks, and documented
operations. M-03/M-04/M-05 are resolved with residual notes; resolve or formally
accept remaining Medium items M-01, M-02, M-06 (narrowed), and M-07 (narrowed)
before treating this as production-ready. No Critical/High release blocker
remains from the checks performed.
