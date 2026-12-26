# Security

This document records the implemented security controls, verification results,
and residual risks for the HRMS. It reflects the code as of 2026-12-26.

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
| Brute force | Per-IP rate limits on auth endpoints (login 60/5 min, register 30/10 min, forgot-password 20/10 min, etc.) via Redis with in-memory fallback |
| Sessions | Server-side `sessions` records, logout revocation, revocation on password reset/change and suspension |
| Email verification / password reset | Single-use hashed opaque tokens with expiry (24h / 1h); dev-only tokens returned in response when `NODE_ENV !== production` |
| Multi-tenant login | Selection token issued after password check when one email maps to multiple tenants |
| Tenant suspension | Inactive tenant/membership/account checks on session validation/refresh |

### Known limitations

- Login does not enforce `emailVerifiedAt` (verification is recorded but not a
  login gate) and has no per-account lockout beyond IP rate limiting.
- Tokens are returned in development responses (`verificationToken`,
  `resetToken`, `invitationToken`) to make local testing possible; production
  mode omits them. Never run production with `NODE_ENV` other than `production`.
- MFA is not implemented.

## Authorization (RBAC and data scope)

- Permission catalog, role-to-permission mapping, and role data scopes live in
  `packages/contracts/src/rbac.ts`.
- `JwtAuthGuard` validates JWT signature/expiry and verifies the session and
  membership/user/tenant statuses.
- `PermissionGuard` requires explicit permissions on routes; frontend route
  hiding is not used as a security boundary.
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
- Residual risk: no antivirus/malware scanning or quarantine workflow is
  implemented; scanning is an optional requirement in the traceability matrix.

## Transport, headers, and secrets

- Helmet is enabled on the API (with cross-origin resource policy for file
  downloads); CORS allowlist is configured via `CORS_ORIGINS` with credentials.
- Caddy adds `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, and
  strips `Server` in the container deployment.
- Cookies become `Secure` when `COOKIE_SECURE=true` (set in production).
- Secrets are provided through environment variables; `.env` is gitignored.
  `.env.example` contains placeholders only.
- CI security workflow runs `pnpm audit --prod --audit-level high` and Gitleaks
  secret scanning (`.gitleaks.toml` allowlists documented placeholders).
- `pnpm.overrides` pins patched versions of transitive packages (`deepmerge-ts`,
  `effect`, `parse5`) to remove known high-severity advisories.

### Residual risks

- No Content-Security-Policy on the Next.js web responses (Helmet CSP applies to
  API responses only). Recommended at reverse proxy/CDN in production.
- No external WAF, intrusion detection, or SIEM shipping is bundled.
- Metrics/alerts are not implemented in-app (`/metrics` is absent); use container
  and database monitoring in production.

## Audit and logging

- Mutations and security events write `audit_logs` rows with tenant, actor,
  action, entity, redacted before/after snapshots, IP, and user agent.
- Audit rows are hash-chained per tenant (`previousHash` → `hash`) and
  `GET /audit-logs/verify` recomputes the chain to detect tampering.
- Request correlation uses `X-Request-ID`; errors include `requestId`.
- Passwords/tokens/secrets are not logged. Structured logging is minimal Nest
  logger output; shipping to a centralized log stack is an operational task.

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
