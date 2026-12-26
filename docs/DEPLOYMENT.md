# Deployment Guide

## Runtime topology

```text
Browser ──HTTPS──> Caddy ──/api/*, /health*──> API (NestJS, port 4000)
                       └──everything else─────> Web (Next.js, port 3000)
API ──PostgreSQL (RLS, role hrms_app)──> PostgreSQL 17
API ──outbox/queues──> Redis 7 ──> Worker (NestJS worker process)
API/Worker ──S3 API──> MinIO/S3 private bucket (or local disk driver)
API ──SMTP──> Mailpit (local) or SMTP provider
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
| `COOKIE_SECURE`, `CORS_ORIGINS` | Set `true` + HTTPS origin in production |
| `ENCRYPTION_KEY` | AES-256-GCM key material for sensitive fields (changing it breaks decryption unless keys are versioned/migrated) |
| `STORAGE_DRIVER` | `local` or `s3` |
| `STORAGE_DIR` | Local storage directory when `STORAGE_DRIVER=local` |
| `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_FORCE_PATH_STYLE` | S3/MinIO private object storage |
| `MAIL_TRANSPORT`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | `log` (local) or `smtp` delivery |
| `MAX_UPLOAD_BYTES`, `PAYROLL_DEFAULT_CURRENCY` | Upload cap and default currency |
| `SWAGGER_ENABLED` | Force-enable `/api/docs` when `NODE_ENV=production` |
| `ALLOW_PRODUCTION_SEED` | Required explicit opt-in for `prisma/seed.ts` in production (avoid) |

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
processing:

```bash
pnpm --filter @hrms/api start:worker   # after pnpm build
```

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
| `worker` | Outbox relay + BullMQ processors | none |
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

### Reverse proxy notes

`infra/caddy/Caddyfile` serves all traffic on `SITE_ADDRESS`, proxies `/api/*`
and `/health*` to `api:4000`, and everything else to `web:3000`. Set
`SITE_ADDRESS=your.domain` with ports 80/443 reachable for automatic TLS
(Caddy stores certs in the `hrms_caddy_data` volume). For a non-Caddy proxy,
preserve the same routes and configure the Next.js build arg
`NEXT_PUBLIC_API_URL=/api/v1`. Add a CSP at the proxy/CDN level if required.

## Backup and restore

Scripts: `infra/scripts/backup.sh`, `infra/scripts/restore.sh`. They target the
Compose `postgres` service using `docker compose exec`; for managed PostgreSQL
run the same `pg_dump`/`pg_restore` commands directly with owner credentials.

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
- [ ] PostgreSQL backups scheduled, checksummed, copied off-host; restore drill
      performed periodically.
- [ ] S3 bucket private, versioned, lifecycle/retention policy aligned with
      document policy.
- [ ] Worker running (healthcheck in Compose) and queue/outbox monitored.
- [ ] `COOKIE_SECURE=true`, HTTPS only, CORS limited to the web origin.
- [ ] Log aggregation, error tracking, DB/Redis/queue/backup alerts configured
      (no in-app `/metrics` or alerting is bundled).
- [ ] Swagger disabled in production unless intentionally enabled.
