# Testing and QA Evidence

**Last executed:** 2026-12-26 (local development environment; Node 26.10.0,
pnpm 10.34.10, PostgreSQL `hrms-postgres` on 55432, Redis `hrms-redis` on 56379)

## Automated suites

| Command | Scope | Result |
|---|---|---|
| `pnpm build` | Turborepo build: config/contracts packages, NestJS API/worker, Next.js web | Passed, 4/4 tasks |
| `pnpm lint` | TypeScript compiler checks for API/packages, ESLint for web | Passed, 6/6 tasks |
| `pnpm typecheck` | Same TypeScript/ESLint gates in dedicated task | Passed, 6/6 tasks |
| `pnpm test` | Jest API + Vitest web | Passed: API 3 suites / 15 tests, web 3 files / 11 tests (26 total) |
| `pnpm test:e2e` | Playwright Chromium smoke against built API + web (`E2E_PORT=3217`) | Passed: 3/3 tests in `apps/web/e2e/smoke.spec.ts` |
| `pnpm --filter @hrms/api exec prisma validate` | Prisma schema validation | Passed (`The schema is valid`) |
| `pnpm audit --prod --audit-level high` | Production dependency tree | Passed: no known vulnerabilities |
| `docker compose config -q` | Compose configuration validation | Passed |
| `restore.sh` drill | Backup/restore into `hrms_restore_test` | Passed: tenants=38, prisma_migrations=1 |
| Health probe smoke | `/health/live`, `/health/ready`, `/api/v1/health`, `/api/v1/health/live`, `/api/v1/health/ready` | Passed: all HTTP 200 (DB/Redis up) |
| Live upload signature smoke | Spoofed `.pdf` vs valid `%PDF-1.4` upload | Spoofed → `400 FILE_SIGNATURE_INVALID`; valid → `201` |
| Worker smoke | `timeout 8s pnpm --filter @hrms/api start:worker` | Booted; relayed queued outbox events and logged invitation email via log transport; stopped by timeout (SIGTERM) |
| Docker API image | `docker build -f infra/docker/api.Dockerfile -t hrms-api:local .` | Built successfully; runtime user `node` |
| Docker web image | `docker build -f infra/docker/web.Dockerfile -t hrms-web:local .` | Built successfully; runtime user `node`, workdir `/app/apps/web` |

### Unit tests

- `apps/api/src/modules/payroll/payroll.calculator.spec.ts` — Decimal payroll
  calculations, earnings/deductions, proration, overtime, tax policy, rounding.
- `apps/api/src/modules/documents/file-validation.spec.ts` — valid/invalid
  magic-byte signatures for PDF, PNG, JPEG, WebP, OOXML, text/CSV, and unknown
  MIME types.
- `apps/api/src/common/utils.spec.ts` — shared utility behavior.
- `apps/web/src/lib/api/client.test.ts`, `src/lib/utils.test.ts`,
  `src/components/ui/form-dialog.test.ts` — API client refresh/error handling,
  formatting helpers, form dialog behavior.

### E2E smoke (`apps/web/e2e/smoke.spec.ts`)

1. Owner logs in, reaches dashboard, navigates to Employees (`EMP-1001` visible)
   and Settings.
2. Invalid credentials show the generic form error.
3. Owner opens every module route (`/dashboard`, `/employees`, `/organization`,
   `/attendance`, `/leave`, `/payroll`, `/recruitment`, `/onboarding`,
   `/offboarding`, `/performance`, `/training`, `/documents`,
   `/notifications`, `/reports`, `/settings`) with no API 4xx/5xx responses.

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
| Onboarding/offboarding | Template instance with 4 tasks; task update; offboarding instance with task | Passed |
| Performance | Cycle, goal + progress, self review submit + finalize | Passed |
| Training | Course, session, enrollment, completion, certificate issued | Passed |
| Invitations | Invite admin + hr_manager; accept token; invited user logs in with assigned role and employee record | Passed |
| Tenant isolation | Fresh tenant cross-reads of demo employee/document/leave → `404`; reports/dashboard scoped | Passed |
| Backup/restore | `backup.sh` custom-format dump + checksum; `restore.sh` into scratch DB; row counts verified | Passed |

### Negative/edge checks

- Unauthenticated requests to protected endpoints → `401`.
- Invalid login → `401 INVALID_CREDENTIALS` with generic message.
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
  scripts (not checked into the repository). See `KNOWN_ISSUES.md`.
- Only 3 Playwright smoke tests cover a subset of the 22 required E2E workflows;
  the remaining workflows were exercised at API level.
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
