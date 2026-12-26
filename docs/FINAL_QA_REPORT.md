# Final QA and Release Audit Report

**Audit date:** 2026-12-26
**Auditor:** Independent QA/security review pass executed in the repository
**Release candidate:** working tree at commit `0273468` plus the QA/docs/DevOps
changes in this pass (uncommitted unless otherwise noted)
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

| Suite | Command | Result |
|---|---|---|
| Build | `pnpm build` | 4/4 tasks passed |
| Lint | `pnpm lint` | 6/6 tasks passed |
| Typecheck | `pnpm typecheck` | 6/6 tasks passed |
| Unit | `pnpm test` | API 3 suites/15 tests, web 3 files/11 tests passed |
| E2E | `pnpm test:e2e` | 3/3 Playwright tests passed (owner login/navigation, invalid login, all module pages with no API errors) |
| Schema | `prisma validate` | Valid |
| Audit | `pnpm audit --prod --audit-level high` | No known vulnerabilities |
| Secret scan | Gitleaks v8.28.0 with `.gitleaks.toml` | No leaks (6 commits, 2.36 MB; working tree also clean) |
| Compose | `docker compose config -q` | Valid |
| API image | `docker build -f infra/docker/api.Dockerfile -t hrms-api:local .` | Built; non-root `node` |
| Web image | `docker build -f infra/docker/web.Dockerfile -t hrms-web:local .` | Built; non-root `node` |
| Backup/restore drill | `infra/scripts/backup.sh` + `restore.sh` | Restored 38 tenants / 1 migration into scratch DB |

## 5. Defects found and resolved in this pass

| ID | Severity | Finding | Resolution |
|---|---|---|---|
| QA-FIX-01 | Medium | Upload validation checked declared MIME/size but not file content; a renamed/spoofed file of an allowed MIME could pass. | Added `file-validation.ts` magic-byte checks (PDF/PNG/JPEG/WebP/OOXML/text/CSV) wired into `documents.service.upload`, plus 9 unit tests (`file-validation.spec.ts`). |
| QA-FIX-02 | Low | Health controller only exposed `/health`; liveness/readiness probes expected by container/CI workflows were absent. Final smoke also caught Nest global-prefix exclusions applying only to the base route, putting probes at `/api/v1/health/*` plus a double-prefixed alias. | Added `/health/live` and `/health/ready` (and `/api/v1` aliases) and per-route prefix exclusions in `main.ts`; readiness returns 503 when DB is unavailable. Final smoke returned 200 for `/health/live`, `/health/ready`, `/api/v1/health/live`, `/api/v1/health/ready`, and `/api/v1/health`. |
| QA-FIX-03 | Medium | `pnpm audit` reported high advisories in transitive build/runtime packages (`deepmerge-ts`, `effect`, `parse5`). | Added `pnpm.overrides` to patched versions; `pnpm audit --prod --audit-level high` is clean and build/tests still pass. |
| QA-FIX-04 | Medium | Deployment artifacts listed in requirements were missing (Dockerfiles, full Compose services, Caddy, CI, backup/restore). | Added `infra/docker/*.Dockerfile`, full `docker-compose.yml`, `infra/caddy/Caddyfile`, `infra/scripts/backup.sh`/`restore.sh`, GitHub workflows, `.dockerignore`, `.gitleaks.toml`; verified Compose config and backup/restore. |
| QA-FIX-05 | Low | `docs/` lacked required API/security/testing/deployment/QA/completion documents and stale status docs contradicted the implemented repo. | Added the missing documents and refreshed README/audit/log/traceability. |

## 6. Findings by severity (open)

**Critical:** None found.
**High:** None found in executed checks.
**Medium:**
- M-01 Requirements baseline: SRS not supplied (`GOV-001` blocked); SRS-specific
  rules cannot be verified.
- M-02 Missing automated integration/authorization/tenant-isolation/concurrency/
  failure-injection/load suites and coverage enforcement; QA flows are manual.
- M-03 Missing scheduled jobs (leave accrual/carryover, absence detection,
  document retention cleanup, backup verification).
- M-04 No malware/antivirus scanning for uploaded documents.
- M-05 Production hardening gaps: no CSP on web responses, no MFA/account
  lockout beyond IP rate limiting, email verification not enforced at login.
- M-06 No `/metrics`/alerting/log shipping bundled. Dev-only transitive
  advisories remain (8 moderate in build/test tooling).
- M-07 Both API and web Docker images built successfully locally as non-root
  `node`; full Compose runtime, registry pushes, CI workflow execution, and
  staging/production deployment were not performed.

**Low:** PDF payslips, XLSX/PDF report exports, auto-onboarding on direct
employee creation, exit-interview/final-settlement models, seat enforcement on
create, incomplete UI accessibility/role-polish tests, floating image tags and
local default credentials in Compose, service-level permission checks on some
read routes.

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
  scopes, separation of duties; negative checks passed (section 3).
- **Tenant isolation:** forced RLS + composite keys + tenant-local context;
  live cross-tenant reads returned 404.
- **Storage:** private local/S3 drivers, magic-byte checks, access logs;
  MinIO initialized in Compose; malware scan absent (M-04).
- **Logging/monitoring:** request IDs and audit logging present; metrics/alert
  stack absent (M-06).
- **Backup/restore:** script executed and verified into scratch DB; restore
  runbook documented; production drill still required.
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
- No load/performance benchmarks, chaos/failure-injection tests, or malware
  scanner integration.
- No mobile/native client (web-responsive only).

## 9. Release recommendation

The implemented HRMS is functionally operational with strong tenant isolation
and authentication controls, passing builds/unit/E2E checks, and documented
operations. Resolve or formally accept Medium items M-01–M-07 before treating
this as production-ready. No Critical/High release blocker remains from the
checks performed.
