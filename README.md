# Full HR Management System (HRMS)

A multi-tenant Human Resource Management System implemented as a pnpm/Turborepo
monorepo with a Next.js 16 App Router frontend, a NestJS 11 REST API + worker,
PostgreSQL/Prisma with forced row-level security, Redis/BullMQ, and private
S3-compatible document storage.

## Current Status

**Core implementation complete and functionally verified; ready for staging
validation.** No Critical/High defects were found in the baseline QA pass. The
2026-12-27 hardening pass added scheduled jobs, plan-limit enforcement,
Prometheus metrics, and nonce-based CSP/security headers; 2026-12-28 added
exit-interview records, clearance tracking, and manual final-settlement payroll
adjustments; 2026-12-29 added email-verification login enforcement, per-account
lockout, and resend verification. The 2026-12-31 pass added optional TOTP MFA
(encrypted secrets, replay protection, hashed recovery codes, login challenge,
settings enrollment UI), synchronous malware scanning with quarantine and
fail-closed default (built-in heuristics or optional ClamAV), and automated
backup restore verification (`verify-backup.sh` + scheduled CI workflow).
The 2027-01-01 pass added payslip PDFs, PDF/XLSX report exports and inline
downloads, an offboarding report, automatic onboarding provisioning on direct
employee creation, a configurable statutory final-settlement estimate, active
session listing/revocation (including sign out of all other sessions), tenant-
enforced MFA policy, stricter route-level permission metadata for attendance and
leave, accessibility fixes, and broader API/web unit tests. The 2027-01-02 pass
fixed the backup verification workflow's shared-contract build and retained its
verification log artifact, and added 19 API service/worker suites (131 tests)
covering health, audit, attendance, leave, employees, organization, workers,
training, performance, and recruitment. Remaining Medium/Low items are tracked
in
[`docs/KNOWN_ISSUES.md`](docs/KNOWN_ISSUES.md). The authoritative SRS was never
supplied, so SRS-specific mapping remains `BLOCKED` (the master prompt and
design docs are the working baseline).

- Build (4/4), lint (6/6), typecheck (6/6), and unit tests passed on
  2027-01-02: API 50 suites / 333 tests, web 17 files / 59 tests (392 total).
  Prisma validate and Compose config passed 2027-01-01. Playwright E2E baseline
  passed 7/7 on 2026-12-29; the MFA challenge UI spec was added and full
  E2E/quarantine live checks require running services.
  The backup verification workflow fix awaits a manual dispatch after push.
  Production dependency audit, Compose config, worker scheduled-job smoke,
  metrics/plan-limit/CSP live checks, and CSP-active E2E passed on 2026-12-27.
  Baseline Gitleaks scan, manual restore drill, and four-migration fresh deploy
  passed on 2026-12-26/29; MFA and malware-scan migrations were added on
  2026-12-31 for the next fresh-deploy check.
- Core workflows verified live: registration, invitations, auth/RBAC/tenant
  isolation (email-verification gate, resend invalidation, per-account
  lockout), employees, attendance, leave, payroll (separation of duties,
  finalize, payslips/PDFs, linked adjustments), recruitment/hire,
  onboarding/offboarding (automatic onboarding provisioning, exit interviews,
  manual linked adjustments, configurable statutory final-settlement estimate),
  performance, training, documents, reports (all nine types incl. offboarding;
  CSV/JSON/XLSX/PDF), notifications, settings, billing plans, audit, and
  active-session management. MFA (including tenant policy), malware
  scanning/quarantine, and backup verification have unit/script/workflow
  coverage through 2027-01-02.
- See [`docs/FINAL_QA_REPORT.md`](docs/FINAL_QA_REPORT.md),
  [`docs/FINAL_COMPLETION_REPORT.md`](docs/FINAL_COMPLETION_REPORT.md), and
  [`docs/DEVELOPMENT_LOG.md`](docs/DEVELOPMENT_LOG.md).

## Technology Stack

- **Web:** Next.js App Router, React 19, TypeScript, Tailwind CSS, TanStack
  Query, React Hook Form, Zod, Recharts, date-fns.
- **API/Worker:** NestJS, REST under `/api/v1`, Prisma ORM, PostgreSQL 17,
  Redis 7/BullMQ, `@nestjs/schedule` cron jobs in the worker, Prometheus metrics
  (`prom-client`), Swagger at `/api/docs`, Argon2id, JWT access + rotating refresh
  cookie + CSRF header, TOTP MFA with tenant policy, built-in/ClamAV document malware
  scanning with quarantine.
- **Web hardening:** nonce-based CSP and security headers in Next 16
  `src/proxy.ts`; Caddy adds Permissions-Policy and HTTPS-only HSTS.
- **Storage/Email:** private local filesystem or MinIO/S3; SMTP, Mailpit,
  console, or memory transport.
- **Infrastructure:** Docker multi-stage images, Compose stack (PostgreSQL,
  Redis, MinIO, Mailpit, migrate, API, worker, web, Caddy), GitHub Actions,
  backup/restore scripts.

## Repository Structure

```text
apps/
  api/        NestJS API/worker, Prisma schema/migrations/seed, Jest tests
  web/        Next.js App Router UI, Vitest tests, Playwright E2E
packages/
  contracts/  Shared Zod schemas, enums, permission catalog, API types
  config/     Shared TypeScript/ESLint configuration
infra/
  docker/     Production API/web Dockerfiles
  caddy/      Compose reverse proxy config
  postgres/   DB role bootstrap
  scripts/    backup.sh / restore.sh / verify-backup.sh
.github/workflows/  CI, E2E, Docker image, security, backup verification workflows
docs/         Architecture, API, security, testing, deployment, QA reports
```

## Quick Start — Docker Compose

Requires Docker with Compose v2. No committed secrets are used; defaults are
local-development only and can be overridden with `.env`.

```bash
# Optional: create .env from the documented template and change local defaults.
cp .env.example .env

# Build/start the full stack (postgres, redis, minio, mailpit, migrate,
# api, worker, web, caddy).
docker compose up -d --build

# App via Caddy: http://localhost:8080  (API proxied at /api, Swagger /api/docs)
# Mail UI: http://localhost:58025   API direct: http://localhost:4000
# MinIO console: http://localhost:59001
```

Compose intentionally does **not** set a project `name`, so it remains
compatible with existing local containers labelled
`full-hr-management-system-hrms-*`.

## Quick Start — Local Development

Requires Node 22+ (verified with Node 26), pnpm 10, and Docker (for PostgreSQL/
Redis/MinIO). Tests use the local Compose infrastructure containers.

```bash
docker compose up -d postgres redis minio minio-init
pnpm install
cp .env.example .env    # adjust values for local process access if needed
pnpm --filter @hrms/api db:generate
pnpm --filter @hrms/api db:migrate
pnpm db:seed

pnpm dev                # API :4000 + web :3000 (or run each workspace dev task)
pnpm --filter @hrms/api start:worker   # background jobs/email worker
```

Local `.env` defaults for host processes use PostgreSQL `localhost:55432`,
Redis `localhost:56379`, and MinIO `localhost:59000` (see `.env.example`).

### Demo seed credentials (local only)

Tenant slug `demo`, password `DemoPass123!`:

`owner@demo.hrms.local`, `admin@demo.hrms.local`, `hr@demo.hrms.local`,
`payroll@demo.hrms.local`, `recruiter@demo.hrms.local`,
`manager@demo.hrms.local`, `employee@demo.hrms.local`,
`aisha@demo.hrms.local`, `marco@demo.hrms.local`.

## Testing and Verification

```bash
pnpm build
pnpm lint
pnpm typecheck
pnpm test
pnpm test:e2e           # Playwright Chromium; API :4000 + seeded DB required
pnpm audit --prod --audit-level high
docker compose config -q
```

Exact results, command output summaries, manual live API flows, backup/restore
drill, and limitations are recorded in [`docs/TESTING.md`](docs/TESTING.md)
and [`docs/FINAL_QA_REPORT.md`](docs/FINAL_QA_REPORT.md).

## Operations

- **Deployment/migrations/TLS/secrets:** [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md)
- **Backup:** `infra/scripts/backup.sh` — custom-format dump + SHA-256 checksum,
  retention via `KEEP_BACKUPS` (default 14); `RUN_MODE=direct` uses
  `DIRECT_DATABASE_URL` with local PostgreSQL tools instead of Compose exec.
- **Restore drill:** `RESTORE_CONFIRM=yes infra/scripts/restore.sh <dump> <new_db>`
  — requires an explicit confirm variable, refuses `postgres` DB, checks the
  checksum, restores into a new database, and prints tenant/migration counts.
- **Automated verification:** `infra/scripts/verify-backup.sh [dump]` checks the
  checksum/archive, restores into a scratch DB (must differ from live), asserts
  core tables, migrations, forced RLS, and optional `VERIFY_MIN_TENANTS`, then
  drops the scratch DB; `.github/workflows/backup-verify.yml` runs a seeded drill
  daily at 03:30 UTC and on manual dispatch, building `@hrms/contracts` before
  seeding and uploading `backup-verification.log` for diagnosis.
- **Health probes:** `/health/live`, `/health/ready` (plus `/api/v1` aliases);
  readiness returns `503` when PostgreSQL is unavailable.
- **Metrics:** opt-in Prometheus `GET /metrics` on the API with
  `METRICS_ENABLED=true` and bearer `METRICS_TOKEN` (HTTP counters/histograms,
  DB/Redis gauges); external scrape/alerting is an operational task.
- **Scheduled jobs:** the worker runs leave accrual, carryover expiry, absence
  detection, and opt-in document retention with per-tenant advisory locks;
  configure via `SCHEDULED_JOBS_*`, `*_CRON`, `ABSENCE_LOOKBACK_DAYS`, and
  `DOCUMENT_RETENTION_DAYS` (see `docs/DEPLOYMENT.md`).
- **Security headers:** nonce-based CSP from `apps/web/src/proxy.ts`; Caddy adds
  Permissions-Policy and HTTPS-only HSTS.
- **Login security:** unverified accounts cannot sign in; failed logins/MFA
  codes lock the account after `AUTH_MAX_FAILED_LOGIN_ATTEMPTS` (default 5) for
  `AUTH_LOCKOUT_MINUTES` (default 15); verification and password reset clear
  lockout state; `POST /auth/resend-verification` and login UI resend links.
  TOTP MFA adds a `POST /auth/mfa/verify` login challenge, enrollment/disable/
  recovery-code endpoints and Settings UI; tenant `features.requireMfa` policy
  is enforced at login and blocks disenrollment. Active sessions are listed at
  `GET /auth/sessions` and can be revoked individually or all others via
  `DELETE /auth/sessions`.
- **Document malware scanning:** uploads are scanned synchronously by
  `MALWARE_SCANNER=builtin|clamav|disabled` (builtin default: EICAR, executable
  headers, PDF active content, OOXML macros; `clamav` streams to a configured
  daemon). Infected files are stored under `quarantine/`, marked
  `QUARANTINED`/`INFECTED`, audited, and blocked from download; scanner failures
  reject uploads by default (`MALWARE_SCAN_FAIL_CLOSED=true`).
- **CI/CD:** `.github/workflows/ci.yml` (quality + E2E),
  `.github/workflows/docker.yml` (API/web image builds, GHCR push),
  `.github/workflows/security.yml` (production audit + Gitleaks),
  `.github/workflows/backup-verify.yml` (daily/manual backup restore drill).

## Documentation

| Document | Description |
|---|---|
| `docs/FINAL_COMPLETION_REPORT.md` | Final 18-section completion report with actual counts/status |
| `docs/FINAL_QA_REPORT.md` | QA inventory, verified flows, defects, severity findings, production audit |
| `docs/API_DOCUMENTATION.md` | Routes, auth, envelopes, errors, pagination, examples |
| `docs/SECURITY.md` | Security controls, threat model, review notes |
| `docs/TESTING.md` | Strategy, commands, exact results, manual flows, limitations |
| `docs/DEPLOYMENT.md` | Local/build/deploy, env vars, migrations, TLS, backup/restore, CI |
| `docs/KNOWN_ISSUES.md` | Known limitations/risks with severity and follow-up |
| `docs/ARCHITECTURE.md` | Architecture, modules, tenancy, auth, jobs, deployment |
| `docs/DATABASE_DESIGN.md` | Data model, RLS, constraints, multi-tenancy |
| `docs/REQUIREMENTS_TRACEABILITY.md` | Requirement status/evidence matrix and E2E checklist |
| `docs/IMPLEMENTATION_PLAN.md` | Phased delivery plan and gates |
| `docs/DEVELOPMENT_LOG.md` | Chronological decisions and progress |
| `docs/PROJECT_AUDIT.md` | Repository audit snapshot (refreshed) |
| `docs/MASTER_PROMPT.md`, `docs/QA_AUDIT_PROMPT.md` | Preserved baseline briefs |
| `docs/SRS.md` | SRS placeholder — authoritative SRS not yet supplied (`BLOCKED`) |

## Next Steps

1. Supply the complete SRS and map it into `docs/REQUIREMENTS_TRACEABILITY.md`.
2. Execute CI workflows in GitHub Actions and deploy to a staging environment
   with managed PostgreSQL/Redis/S3/SMTP and a TLS domain; run a restore drill.
3. Address or formally accept remaining Medium/Low items in
   `docs/KNOWN_ISSUES.md` (external Prometheus/Grafana/alerting and log
   shipping, expanded automated integration/security/concurrency suites,
   per-workflow E2E coverage and an automated accessibility audit).
4. Execute the MFA/malware/backup-verify workflows and E2E specs against
   running services/staging, and complete a fresh-deploy check of all six
   migrations.

No secrets or production credentials belong in this repository. Use
`.env.example` placeholders and a secret manager in deployed environments.
