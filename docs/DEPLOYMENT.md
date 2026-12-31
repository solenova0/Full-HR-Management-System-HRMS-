# Deployment Guide

## Runtime topology

```text
Browser ──HTTPS──> Caddy ──/api/*, /health*──> API (NestJS, port 4000)
                       └──everything else─────> Web (Next.js, port 3000)
API ──PostgreSQL (RLS, role hrms_app)──> PostgreSQL 17
API ──outbox/queues──> Redis 7 ──> Worker (NestJS worker process + scheduled jobs)
API/Worker ──S3 API──> MinIO/S3 private bucket (or local disk driver)
API ──SMTP──> Mailpit (local) or SMTP provider
Prometheus (optional) ──Bearer token──> API /metrics
```

The API and worker use the same image (`infra/docker/api.Dockerfile`) with
different commands (`node dist/main.js` vs `node dist/worker.js`). The web image
is `infra/docker/web.Dockerfile`.

## Configuration

Copy `.env.example` to `.env` for local development and replace all
`change-me`/local secrets in shared or production environments.

| Variable | Purpose |
|---|---|
| `NODE_ENV` | `development`, `test`, or `production` (production hides Swagger/dev tokens and requires explicit seed override) |
| `API_PORT` / `WEB_PORT` | Service listen ports (default 4000/3000) |
| `APP_URL`, `API_URL`, `NEXT_PUBLIC_API_URL` | Browser origin, server-side API URL, browser API base (`/api/v1` behind Caddy) |
| `DATABASE_URL` | Runtime connection as non-owner `hrms_app` role (RLS enforced) |
| `DIRECT_DATABASE_URL` | Migration/seed connection as table owner `hrms_owner` |
| `MIGRATION_DATABASE_URL` | Recorded owner URL for external migration jobs (Prisma uses `DIRECT_DATABASE_URL`) |
| `REDIS_URL`, `QUEUE_PREFIX`, `WORKER_CONCURRENCY` | Redis/BullMQ configuration |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `ACCESS_TOKEN_TTL_SECONDS`, `REFRESH_TOKEN_TTL_DAYS` | Token signing/rotation settings; use ≥32-byte random secrets |
| `AUTH_MAX_FAILED_LOGIN_ATTEMPTS`, `AUTH_LOCKOUT_MINUTES` | Per-account failed-login/MFA-code lockout threshold and duration (defaults 5 attempts / 15 minutes) |
| `MFA_ISSUER`, `MFA_ENROLLMENT_TTL_MINUTES`, `MFA_TOKEN_TTL_SECONDS` | TOTP issuer label, pending-enrollment lifetime (default 10 min), and login MFA challenge lifetime (default 300s) |
| `COOKIE_SECURE`, `CORS_ORIGINS` | Set `true` + HTTPS origin in production |
| `ENCRYPTION_KEY` | AES-256-GCM key material for sensitive fields and MFA secrets (changing it breaks decryption/enrollments unless keys are versioned/migrated) |
| `STORAGE_DRIVER` | `local` or `s3` |
| `STORAGE_DIR` | Local storage directory when `STORAGE_DRIVER=local` |
| `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_FORCE_PATH_STYLE` | S3/MinIO private object storage |
| `MAIL_TRANSPORT`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | `log` (local) or `smtp` delivery |
| `MAX_UPLOAD_BYTES`, `PAYROLL_DEFAULT_CURRENCY` | Upload cap and default currency |
| `MALWARE_SCANNER`, `MALWARE_SCAN_FAIL_CLOSED`, `CLAMAV_HOST`, `CLAMAV_PORT`, `CLAMAV_TIMEOUT_MS` | Document upload scanner (`builtin` default, `clamav`, or `disabled`), fail-closed behavior on scan failure (default `true`), and ClamAV daemon connection/timeout settings |
| `SWAGGER_ENABLED` | Force-enable `/api/docs` when `NODE_ENV=production` |
| `ALLOW_PRODUCTION_SEED` | Required explicit opt-in for `prisma/seed.ts` in production (avoid) |
| `METRICS_ENABLED`, `METRICS_TOKEN` | Opt-in Prometheus `GET /metrics`; requires both `true` and a non-empty bearer token, otherwise returns `404` (`401` for a wrong token) |
| `SCHEDULED_JOBS_ENABLED` | Enables worker cron registration (default `true` in Compose; API does not load the scheduling module) |
| `SCHEDULED_JOBS_TIMEZONE` | Cron timezone (default `UTC`); job execution still resolves each tenant’s timezone for business dates |
| `LEAVE_ACCRUAL_CRON`, `CARRYOVER_EXPIRY_CRON`, `ABSENCE_DETECTION_CRON`, `DOCUMENT_RETENTION_CRON` | 6-field cron expressions (seconds first); defaults `0 15 0 1 * *`, `0 30 0 * * *`, `0 0 1 * * *`, `0 0 2 * * *` |
| `SCHEDULED_JOBS_RUN_ON_BOOT` | If `true`, run all scheduled jobs once after worker startup (useful for controlled backfills/smoke; safe due idempotency + advisory locks) |
| `ABSENCE_LOOKBACK_DAYS` | Number of prior local days checked by absence detection (default `1`, minimum `1`) |
| `DOCUMENT_RETENTION_DAYS` | Global retention days for soft-deleted documents; `0` (default) disables unless a tenant sets `features.documentRetentionDays` (explicit tenant `0` disables) |

Compose host-port overrides: `POSTGRES_PORT` (55432), `REDIS_PORT` (56379),
`MINIO_PORT` (59000), `MINIO_CONSOLE_PORT` (59001), `MAILPIT_SMTP_PORT` (51025),
`MAILPIT_UI_PORT` (58025), `API_HOST_PORT` (4000), `WEB_HOST_PORT` (3000),
`HTTP_PORT` (8080), `HTTPS_PORT` (8443), `SITE_ADDRESS` (`:80` inside Caddy).

## Local development

Prerequisites: Node 22+ (tested with 26), pnpm 10.34.10, Docker + Compose v2.

```bash
cp .env.example .env
docker compose up -d postgres redis
pnpm install --frozen-lockfile
pnpm --filter @hrms/api db:generate
pnpm db:migrate
pnpm db:seed
pnpm dev            # API :4000, web :3000
```

Run the background worker in a separate terminal when testing email/outbox
processing and scheduled jobs:

```bash
pnpm --filter @hrms/api start:worker   # after pnpm build
```

Scheduled jobs (leave accrual, carryover expiry, absence detection, document
retention) are only instantiated in the worker process. To run them once
immediately without registering cron timers:

```bash
SCHEDULED_JOBS_ENABLED=false SCHEDULED_JOBS_RUN_ON_BOOT=true \
  pnpm --filter @hrms/api start:worker
```

Each job loops over non-deleted tenants, takes a transaction-scoped advisory
lock per tenant/job (`pg_try_advisory_xact_lock`), and skips a tenant when
another worker holds the lock. Re-running jobs is idempotent; failures are
isolated per tenant and logged in the worker summary.

Seeded demo tenant: `demo`, owner `owner@demo.hrms.local` (password
`DemoPass123!`); additional seeded users use the same password and
`@demo.hrms.local` addresses.

## Full container stack

```bash
docker compose up -d --build
```

Services and defaults:

| Service | Purpose | Host access |
|---|---|---|
| `postgres` | PostgreSQL 17 with RLS/roles init (`infra/postgres`) | `localhost:55432` |
| `redis` | BullMQ/outbox/rate-limit backend | `localhost:56379` |
| `minio` + `minio-init` | Private S3-compatible document bucket `hrms-documents` | `localhost:59000` API, `:59001` console |
| `mailpit` | SMTP sink + web UI | `localhost:51025` SMTP, `:58025` UI |
| `migrate` | One-shot `prisma migrate deploy` using owner URL | exits on success |
| `api` | NestJS API | `localhost:4000` |
| `worker` | Outbox relay + BullMQ processors + scheduled jobs | none |
| `web` | Next.js production server | `localhost:3000` |
| `caddy` | Reverse proxy (`/api/*`, `/health*` → API; rest → web) | `http://localhost:8080` |

The stack healthchecks PostgreSQL, Redis, MinIO, Mailpit, the API readiness
endpoint (`/api/v1/health/ready`), the web `/login` page, and the Caddy health
route. `migrate` runs before API/worker/web start. Images run as the non-root
`node` user.

## Production deployment

1. **Provision** PostgreSQL 17 (or managed equivalent), Redis, an S3 bucket with
   versioning/private ACL, and an SMTP provider.
2. **Create database roles** using `infra/postgres/init/01-roles.sql` (owner
   schema owner `hrms_owner`; runtime `hrms_app` without `BYPASSRLS`). Replace
   the example passwords before production use.
3. **Build images** in CI (`.github/workflows/docker.yml`) or locally:
   ```bash
   docker build -f infra/docker/api.Dockerfile -t registry.example/hrms-api:$TAG .
   docker build -f infra/docker/web.Dockerfile --build-arg NEXT_PUBLIC_API_URL=/api/v1 -t registry.example/hrms-web:$TAG .
   ```
4. **Configure secrets** in the platform secret manager/environment. Set
   `NODE_ENV=production`, `COOKIE_SECURE=true`, HTTPS `APP_URL`/`CORS_ORIGINS`,
   strong JWT/encryption keys, and `STORAGE_DRIVER=s3` (or a persistent volume
   for `STORAGE_DIR`). Do not enable `SWAGGER_ENABLED` or
   `ALLOW_PRODUCTION_SEED` unless explicitly required.
5. **Run migrations as a one-off job** using the API image and the owner
   connection:
   ```bash
   ./node_modules/.bin/prisma migrate deploy   # workdir /app/apps/api, DIRECT_DATABASE_URL=owner URL
   ```
   Never run migrations automatically on API startup. Use expand/contract
   migrations for zero-downtime releases.
6. **Start/replace** API and worker replicas from the same image; then web; then
   Caddy/reverse proxy with TLS. Roll out with health probes:
   - liveness: `GET /health/live`
   - readiness: `GET /health/ready` (503 when DB unavailable)
7. **Smoke test:** login, dashboard, employee list, document upload/download,
   report run, health endpoints.
8. **Rollback:** forward-fix preferred. For destructive migrations restore the
   pre-deploy backup into a new database and switch `DATABASE_URL` after
   verification.

### Reverse proxy, CSP, and metrics

`infra/caddy/Caddyfile` serves all traffic on `SITE_ADDRESS`, proxies `/api/*`
and `/health*` to `api:4000`, and everything else to `web:3000`. Set
`SITE_ADDRESS=your.domain` with ports 80/443 reachable for automatic TLS
(Caddy stores certs in the `hrms_caddy_data` volume). For a non-Caddy proxy,
preserve the same routes and configure the Next.js build arg
`NEXT_PUBLIC_API_URL=/api/v1`.

The Next.js app applies a per-request nonce-based CSP and static security
headers through `apps/web/src/proxy.ts` (Next 16 proxy convention). Pages are
rendered dynamically (`await connection()` in the root layout) so Next can
attach the request nonce to framework/page scripts. In production, Helmet
protects API responses, Caddy adds `X-Content-Type-Options`, `X-Frame-Options`,
`Referrer-Policy`, `Permissions-Policy`, and HTTPS-only HSTS, and strips `Server`.
Do not add a second static CSP at a CDN/proxy that would override the nonce
header; if using a non-Caddy edge proxy, preserve the `Content-Security-Policy`
and `X-Forwarded-Proto` headers and forward TLS metadata correctly. If
`NEXT_PUBLIC_API_URL` is an absolute URL at runtime, its origin is included in
`connect-src`; keep `/api/v1` relative in the standard Compose build so browser
calls are same-origin and proxied through Next rewrites.

Prometheus metrics are opt-in: set `METRICS_ENABLED=true` and a strong
`METRICS_TOKEN`, then scrape `GET /metrics` on the API origin with
`Authorization: Bearer <token>`. The endpoint is outside `/api/v1`, skipped by
the HTTP metrics interceptor, and not exposed by the default Caddy routes; scrape
it over the internal network or add an authenticated/allowlisted proxy route.
The endpoint returns `404 METRICS_DISABLED` when disabled or when no token is
configured, and `401 METRICS_UNAUTHORIZED` for an invalid token. No
Prometheus/Grafana/alerting or log-shipping stack is bundled; configure those
operationally for production SLAs.

## Backup and restore

Scripts: `infra/scripts/backup.sh`, `infra/scripts/restore.sh`,
`infra/scripts/verify-backup.sh`. By default they target the Compose `postgres`
service using `docker compose exec`. Set `RUN_MODE=direct` with
`DIRECT_DATABASE_URL` to use local PostgreSQL client tools against any
PostgreSQL instance (the `?schema=` query string is stripped for libpq tools).
Client tools should match or exceed the server major version.

Backup (daily cron/CI job suggested):

```bash
BACKUP_DIR=/var/backups/hrms KEEP_BACKUPS=14 ./infra/scripts/backup.sh
```

- Produces `hrms-<UTC timestamp>.dump` (custom format, compression, `--no-owner`
  preserving grants to `hrms_app`) and a `.sha256` checksum.
- Keeps the newest `KEEP_BACKUPS` dumps; copy dumps off-host and enable S3
  versioning/object lifecycle for document storage as well.

Restore (tested drill, run 2026-12-26):

```bash
RESTORE_CONFIRM=yes ./infra/scripts/restore.sh \
  /path/to/hrms-20261226T051442Z.dump hrms_restore
```

The script verifies the checksum/archive, drops and recreates only the named
target database, restores with `pg_restore --no-owner --exit-on-error`, and
prints tenant/migration counts. The drill restored 38 tenants and 1 migration.
For production: stop writes/API worker, take a fresh backup, restore into a new
database, validate application smoke tests against it, then update
`DATABASE_URL`/`DIRECT_DATABASE_URL` and restart API/worker. Never point the
restore script at the live database without a verified backup.

Automated verification drill:

```bash
# Verify newest backup in BACKUP_DIR, or pass a specific dump path
./infra/scripts/verify-backup.sh
./infra/scripts/verify-backup.sh /path/to/hrms-20261226T051442Z.dump
```

- Requires a `.sha256` checksum by default (`REQUIRE_CHECKSUM=false` overrides
  for legacy dumps), validates the archive, restores into a scratch database
  (`VERIFY_DB`, default `hrms_verify`, which must differ from the live DB),
  then checks `_prisma_migrations`, core tables (`tenants`, `users`,
  `employees`, `documents`, `audit_logs`), forced-RLS tables, and optional
  `VERIFY_MIN_TENANTS` before dropping the scratch database. Set
  `KEEP_VERIFY_DB=true` to inspect it.
- `.github/workflows/backup-verify.yml` runs this drill daily at 03:30 UTC and
  on manual dispatch: it starts PostgreSQL 17, applies migrations, seeds the
  demo tenant, runs `backup.sh` and `verify-backup.sh` in direct mode, and
  requires at least one restored tenant. Monitor workflow failures and combine
  with off-host backup replication for production protection.

## CI/CD

- `.github/workflows/ci.yml` — `quality` job: install, Prisma generate/validate,
  build, lint, typecheck, unit tests. `e2e` job: PostgreSQL 17 + Redis service
  containers, role creation, migrate, seed, build, Playwright Chromium, smoke
  tests; uploads artifacts on failure.
- `.github/workflows/docker.yml` — builds API/worker and web images; pushes to
  GHCR on `main` and version tags after login; pull requests build without push.
- `.github/workflows/security.yml` — production dependency audit (high+) and
  Gitleaks secret scan using `.gitleaks.toml`.

Configure branch protection to require CI jobs on `main`.

## Operations checklist

- [ ] Secrets rotated and stored in a secret manager.
- [ ] PostgreSQL backups scheduled, checksummed, copied off-host; automated
      restore verification (`.github/workflows/backup-verify.yml`) monitored and
      periodic manual drills performed against production-sized data.
- [ ] S3 bucket private, versioned, lifecycle/retention policy aligned with
      document policy.
- [ ] Worker running (healthcheck in Compose) with scheduled jobs enabled and
      logs monitored; queue/outbox and job summaries checked.
- [ ] Scheduled job cron expressions/timezone reviewed; document retention
      policy (`DOCUMENT_RETENTION_DAYS` or tenant `features.documentRetentionDays`)
      approved before enabling; backup verification workflow alerts reviewed.
- [ ] `COOKIE_SECURE=true`, HTTPS only, CORS limited to the web origin.
- [ ] CSP/security headers verified through the production proxy; HSTS active
      only on HTTPS.
- [ ] Log aggregation, error tracking, DB/Redis/queue/backup alerts configured.
      If using the built-in Prometheus endpoint, `METRICS_ENABLED=true`,
      `METRICS_TOKEN` set/rotated, scrape restricted, and external
      Prometheus/Grafana/alerting configured (not bundled).
- [ ] Swagger disabled in production unless intentionally enabled.
