# HRMS Architecture

**Status:** Proposal for approval
**Version:** 0.1
**Date:** 2026-12-21
**Inputs:** `docs/MASTER_PROMPT.md`; SRS **not yet received**

> This architecture is designed from the master prompt and the module list it
> mandates. SRS-specific business rules (especially payroll tax/pension rules,
> leave accrual policies, approval chains, and report definitions) are marked as
> pending. No implementation starts until the architecture is approved.

---

## 1. Purpose and Scope

Build a multi-tenant, production-oriented Human Resource Management System
covering the complete employee lifecycle and the back-office functions required
to operate it:

- Identity, tenancy, memberships, roles, permissions, invitations, sessions.
- Organization structure, employees, employment history, documents.
- Attendance, schedules, leave.
- Payroll configuration, calculation, approval, finalization, payslips.
- Recruitment, onboarding, offboarding.
- Performance, training.
- Notifications, reports, audit, settings, subscriptions.

The system is a **modular monolith** with a Next.js App Router frontend and a
NestJS REST API backed by PostgreSQL, Redis/BullMQ, and S3-compatible storage.

---

## 2. Architectural Drivers and Constraints

| Driver | Implication |
|---|---|
| Multi-tenant SaaS | Every tenant-owned row carries `tenant_id`; tenant context is enforced in auth, repositories, and PostgreSQL RLS. |
| Sensitive HR and payroll data | Strong authorization, field-level protection, private document storage, audit trail, no PII in logs. |
| Financial correctness | Decimal arithmetic, versioned payroll rules, immutable finalized snapshots, idempotent and transactional processing. |
| Concurrency | Unique constraints, partial indexes, exclusion constraints, row locks, optimistic versioning, idempotency keys. |
| Long-running work | BullMQ queues for payroll calculation, exports, absence detection, notifications, and maintenance. |
| Testability | Pure domain logic, explicit boundaries, dependency injection, isolated integration tests. |
| Deployment simplicity | Docker Compose for local and reference deployment; managed services supported in production. |
| Team scalability | Feature modules with explicit public interfaces and acyclic dependencies. |

---

## 3. System Context

```mermaid
flowchart LR
    U[Browser<br/>Next.js web app] -->|HTTPS same-origin /api/v1| P[Caddy / TLS]
    P -->|/*| W[Next.js web]
    P -->|/api/*| A[NestJS API]
    A --> DB[(PostgreSQL)]
    A --> R[(Redis)]
    A --> S3[(S3-compatible storage)]
    A --> SMTP[SMTP / Mailpit]
    A --> Q[BullMQ queues in Redis]
    WK[Worker process<br/>same codebase, worker entrypoint] --> Q
    WK --> DB
    WK --> S3
    WK --> SMTP
```

The browser only talks to the web origin. In production Caddy routes `/api/*`
to the API and everything else to Next.js; in development Next.js rewrites
`/api/*` to the local API. This keeps cookies first-party and avoids CORS in the
normal browser flow.

---

## 4. Technology Stack

| Layer | Choice | Notes |
|---|---|---|
| Monorepo | pnpm workspaces + Turborepo | Shared lint/typecheck/test/build pipeline; pinned versions in lockfile. |
| Web | Next.js App Router, React, TypeScript, Tailwind CSS, shadcn/ui | Server components for shell and initial data; client components for interactive forms/tables. |
| Web data | TanStack Query, TanStack Table, React Hook Form, Zod, Recharts, date-fns / date-fns-tz | Query caching, server-side tables, shared validation, charts, timezone-safe dates. |
| API | NestJS, TypeScript, REST, Swagger/OpenAPI | Modular monolith; versioned REST under `/api/v1`. |
| Contracts | Zod schemas shared via `packages/contracts` + `nestjs-zod` | One source of truth for request/response validation and types. |
| Persistence | PostgreSQL 16+, Prisma ORM | Prisma migrations plus raw SQL migrations for RLS, partial indexes, exclusion constraints, and recursive CTEs. |
| Cache / queues | Redis 7+, BullMQ | Cache, rate limiting, distributed locks, job queues. |
| Auth | Argon2id, JWT access tokens, opaque rotating refresh tokens | Refresh tokens stored hashed; sessions revocable. |
| Files | S3-compatible object storage (MinIO in dev) | Private buckets; authorization before short-lived downloads. |
| Email | Nodemailer over SMTP (Mailpit in dev) | Templates in code; delivery through queue. |
| Runtime | Node.js LTS (pinned in Phase 0), Docker | Multi-stage builds; non-root runtime. |
| Proxy | Caddy | Automatic TLS, routing, security headers. |
| CI/CD | GitHub Actions | Lint, typecheck, unit, integration, E2E, build, security scans. |
| Testing | Jest (API), Vitest + React Testing Library (web), Playwright (E2E) | Real PostgreSQL/Redis in integration and E2E. |

Exact dependency versions are pinned and recorded in ADRs during Phase 0; no
additional production technology is introduced without an ADR.

---

## 5. Repository Layout

```text
.
├── apps/
│   ├── api/
│   │   ├── prisma/
│   │   │   ├── schema.prisma
│   │   │   ├── migrations/
│   │   │   └── seed.ts
│   │   ├── src/
│   │   │   ├── main.ts                  # HTTP entrypoint
│   │   │   ├── worker.ts                # BullMQ worker/scheduler entrypoint
│   │   │   ├── app.module.ts
│   │   │   ├── common/                  # Platform and shared kernel
│   │   │   │   ├── auth/
│   │   │   │   ├── tenancy/
│   │   │   │   ├── rbac/
│   │   │   │   ├── database/
│   │   │   │   ├── queue/
│   │   │   │   ├── storage/
│   │   │   │   ├── mail/
│   │   │   │   ├── crypto/
│   │   │   │   ├── errors/
│   │   │   │   ├── logging/
│   │   │   │   └── validation/
│   │   │   ├── modules/
│   │   │   │   ├── auth/
│   │   │   │   ├── tenants/
│   │   │   │   ├── users/
│   │   │   │   ├── memberships/
│   │   │   │   ├── roles/
│   │   │   │   ├── permissions/
│   │   │   │   ├── organization/
│   │   │   │   ├── employees/
│   │   │   │   ├── attendance/
│   │   │   │   ├── schedules/
│   │   │   │   ├── leave/
│   │   │   │   ├── payroll/
│   │   │   │   ├── recruitment/
│   │   │   │   ├── onboarding/
│   │   │   │   ├── offboarding/
│   │   │   │   ├── performance/
│   │   │   │   ├── training/
│   │   │   │   ├── documents/
│   │   │   │   ├── notifications/
│   │   │   │   ├── reports/
│   │   │   │   ├── audit/
│   │   │   │   ├── settings/
│   │   │   │   └── subscriptions/
│   │   │   └── workers/
│   │   ├── test/
│   │   └── package.json
│   └── web/
│       ├── src/
│       │   ├── app/
│       │   │   ├── (auth)/
│       │   │   └── (app)/
│       │   ├── components/
│       │   │   ├── ui/                  # shadcn/ui primitives
│       │   │   └── shared/              # DataTable, PageHeader, EmptyState, etc.
│       │   ├── features/
│       │   │   ├── auth/
│       │   │   ├── dashboard/
│       │   │   ├── organization/
│       │   │   ├── employees/
│       │   │   ├── attendance/
│       │   │   ├── leave/
│       │   │   ├── payroll/
│       │   │   ├── recruitment/
│       │   │   ├── onboarding/
│       │   │   ├── offboarding/
│       │   │   ├── performance/
│       │   │   ├── training/
│       │   │   ├── documents/
│       │   │   ├── reports/
│       │   │   ├── notifications/
│       │   │   └── settings/
│       │   ├── lib/
│       │   │   ├── api/                 # fetch client, queries, mutations
│       │   │   ├── auth/                # session context, refresh
│       │   │   ├── permissions/         # visibility helpers (UX only)
│       │   │   └── utils/
│       │   └── styles/
│       ├── public/
│       └── e2e/
├── packages/
│   ├── contracts/                       # Zod schemas, enums, permission catalog
│   │   └── src/
│   └── config/                          # shared tsconfig, eslint, prettier
├── infra/
│   ├── docker/                          # Dockerfiles, entrypoints
│   ├── caddy/                           # Caddyfile
│   └── scripts/                         # backup, restore, wait-for-db
├── docs/
├── .github/workflows/
├── docker-compose.yml
├── pnpm-workspace.yaml
├── turbo.json
└── package.json
```

### Backend module shape

Each domain module follows the same internal layout:

```text
modules/<module>/
  <module>.module.ts
  api/                  # controllers, guards/decorators if module-specific
  application/          # use cases, orchestration, transactions, policies
  domain/               # pure entities, value objects, rules, calculators
  infrastructure/       # Prisma repositories, mappers, job processors
  public/               # public interfaces/ports exported to other modules
```

### Dependency rules

1. Controllers depend on application services; they contain no business logic.
2. Application services depend on domain and repository ports.
3. Domain code has no NestJS, Prisma, Redis, HTTP, or filesystem imports.
4. Infrastructure implements ports owned by application/domain.
5. Cross-module calls go through a module's `public/` interface or domain
   events. No module imports another module's repository or Prisma models.
6. No circular module dependencies. Enforced in CI with dependency-cruiser or
   ESLint boundary rules.
7. `common/` is a shared kernel with no domain imports; domain modules may
   import it, but it never imports domain modules.

---

## 6. Backend Modules

| Module | Responsibilities | Owns (primary tables) | Key permissions | Depends on |
|---|---|---|---|---|
| **AuthModule** | Registration, login, logout, refresh rotation, email verification, password reset, invitation acceptance, session invalidation | `users`, `sessions`, `verification_tokens`, `invitations` | `auth:*` (authenticated self-service) | Users, Memberships, Tenants, Roles, Mail, Audit, Crypto |
| **TenantsModule** | Tenant lifecycle, onboarding, suspension, tenant settings bootstrap, slug uniqueness | `tenants`, `tenant_settings` | `tenant:read`, `tenant:update`, `tenant:manage` | Settings, Subscriptions, Audit |
| **UsersModule** | Global user identity, profile, status, password changes, session listing/revocation | `users`, `sessions` | `user:read`, `user:update`, `user:manage` | Auth, Audit |
| **MembershipsModule** | User-to-tenant membership, invitations, suspension, seat status, role assignment | `memberships`, `membership_roles` | `membership:read`, `membership:invite`, `membership:update`, `membership:remove` | Tenants, Users, Roles, Audit |
| **RolesModule** | System and custom roles, role permission assignment, scope assignment | `roles`, `role_permissions`, `membership_roles` | `role:read`, `role:create`, `role:update`, `role:delete`, `role:assign` | Permissions, Audit |
| **PermissionsModule** | Permission catalog, effective permission resolution, cache invalidation | `permissions` (seeded global catalog) | `permission:read` | Employees (for context), Audit |
| **OrganizationModule** | Departments, positions, locations, org hierarchy, holidays | `departments`, `positions`, `locations`, `holidays` | `organization:read`, `organization:manage` | Employees (manager reference), Audit |
| **EmployeesModule** | Employee profile, lifecycle, employment history, transfers, promotions, termination, emergency contacts, bank details, compensation assignment | `employees`, `employment_history`, `employee_emergency_contacts`, `employee_bank_accounts`, `employee_documents` | `employee:read`, `employee:create`, `employee:update`, `employee:delete`, `employee:terminate`, `compensation:read`, `compensation:manage` | Organization, Documents, Settings, Audit |
| **AttendanceModule** | Check-in/out, active sessions, daily summaries, overtime, absence detection, adjustments, attendance reports | `attendance_sessions`, `attendance_daily_summaries`, `attendance_adjustments` | `attendance:read`, `attendance:manage`, `attendance:approve`, `attendance:adjust` | Employees, Schedules, Leave (public query), Audit |
| **SchedulesModule** | Work schedules, weekly patterns, grace/break rules, holiday calendar, working-day calculations | `work_schedules`, `work_schedule_days`, `holidays` | `schedule:read`, `schedule:manage` | Organization, Audit |
| **LeaveModule** | Leave types, policies, accrual, balances, requests, approval workflow, cancellation, ledger, history | `leave_types`, `leave_policies`, `leave_balances`, `leave_requests`, `leave_request_days`, `leave_approvals`, `leave_ledger` | `leave:request`, `leave:read`, `leave:approve`, `leave:reject`, `leave:manage`, `leave:policy:manage` | Employees, Schedules (working days/holidays), Notifications (events), Audit |
| **PayrollModule** | Salary components/structures, assignments, tax/pension policies, overtime rules, periods, runs, calculation, approval, finalization, payslips, adjustments | `salary_components`, `salary_structures`, `salary_structure_components`, `employee_salary_assignments`, `employee_salary_component_overrides`, `tax_policies`, `pension_policies`, `payroll_rule_versions`, `payroll_periods`, `payroll_runs`, `payroll_run_employees`, `payroll_run_lines`, `payroll_adjustments`, `payslips` | `payroll:read`, `payroll:configure`, `payroll:process`, `payroll:approve`, `payroll:finalize`, `payslip:read`, `payslip:read:self` | Employees, Attendance (approved summaries), Leave (paid/unpaid), Schedules, Documents, Audit |
| **RecruitmentModule** | Job requisitions, candidates, applications, interviews, feedback, offers, hiring conversion | `job_requisitions`, `candidates`, `applications`, `interviews`, `offers` | `recruitment:read`, `recruitment:manage`, `recruitment:interview`, `recruitment:offer`, `recruitment:hire` | Organization, Documents, Employees (hire), Onboarding (event), Audit |
| **OnboardingModule** | Templates, task definitions, onboarding instances and tasks | `onboarding_templates`, `onboarding_template_tasks`, `onboarding_instances`, `onboarding_tasks` | `onboarding:read`, `onboarding:manage`, `onboarding:complete` | Employees, Documents, Audit |
| **OffboardingModule** | Offboarding checklists, tasks, exit interviews, clearance completion, manual final-settlement payroll adjustments via `PayrollModule` | `offboarding_instances`, `offboarding_tasks`, `exit_interviews` | `onboarding:read`, `onboarding:manage` | Employees, Documents, Payroll (final settlement), Audit |
| **PerformanceModule** | Cycles, goals, self/manager/peer reviews, ratings | `performance_cycles`, `goals`, `performance_reviews`, `review_ratings` | `performance:read`, `performance:manage`, `performance:review` | Employees, Audit |
| **TrainingModule** | Courses, sessions, enrollments, completion, certificates | `training_courses`, `training_sessions`, `training_enrollments`, `training_certificates` | `training:read`, `training:manage`, `training:enroll` | Employees, Documents, Audit |
| **DocumentsModule** | Private upload/download, metadata, categories, visibility, checksum, malware scanning/quarantine, access log, retention | `documents`, `document_access_logs` | `document:read`, `document:upload`, `document:delete`, `document:manage` | Storage, Crypto, Audit |
| **NotificationsModule** | In-app notifications, preferences, email dispatch via queue, templates | `notifications`, `notification_preferences`, `outbox_events` relay | `notification:read`, `notification:preferences` | Users, Queue, Mail, Audit |
| **ReportsModule** | Dashboard aggregates, operational reports, CSV/XLSX exports | `report_exports` (artifacts via Documents) | `report:read`, `report:export` | Public query interfaces of all modules, Queue, Documents |
| **AuditModule** | Append-only audit trail, hash chain, audit query, retention | `audit_logs`, `outbox_events` infrastructure | `audit:read`, `audit:export` | Common audit writer, Queue |
| **SettingsModule** | Tenant settings, localization, working defaults, notification defaults, branding | `tenant_settings` | `settings:read`, `settings:manage` | Tenants, Audit |
| **SubscriptionsModule** | Plans, tenant subscription, seat/feature enforcement, invoices | `plans`, `subscriptions`, `subscription_invoices` | `subscription:read`, `subscription:manage`, `subscription:billing` | Tenants, Membership (seat count), Audit |

### Cross-module communication

- **Synchronous, in-module calls:** through explicit `public/` query or command
  interfaces exported by the provider module's NestJS module.
- **Asynchronous side effects:** domain events written to the transactional
  outbox in the same database transaction as the business change. The outbox
  relay publishes to BullMQ; consumers are idempotent.
- **No shared table access:** a module never queries another module's tables
  directly. Reports use public read/query interfaces or dedicated read models,
  and still apply tenant and data-scope filters.

Examples:

- `LeaveModule` depends on `SchedulesModule.WorkCalendar` to count working days
  and on `EmployeesModule` for employee data. It publishes `leave.approved`;
  `AttendanceModule` consumes it to mark leave days without a circular module
  dependency.
- `PayrollModule` reads approved attendance summaries, approved leave, and
  employee compensation through public query interfaces, then snapshots all
  inputs into the run.
- `OffboardingModule` integrates final settlement through `PayrollModule`
  transactional adjustment helpers (`createAdjustmentInTransaction` /
  `deleteAdjustmentInTransaction`), preserving payroll eligibility, run-lock,
  calculated-run reset, and audit rules without direct table writes.
  `payroll_officer` also holds `onboarding:read` to open offboarding records
  while `hr_manager` remains without payroll settlement permissions.
- `RecruitmentModule` converts an accepted offer into an employee through
  `EmployeesModule` and emits `employee.hired`, which `OnboardingModule`
  consumes.
- `DocumentsModule` is the only module allowed to call S3. Other modules link
  to document IDs.

---

## 7. Request Lifecycle

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser
    participant P as Caddy
    participant A as NestJS API
    participant G as Guards
    participant C as Controller
    participant S as Application Service
    participant D as Domain + Policy
    participant R as Repository / Prisma
    participant DB as PostgreSQL

    B->>P: HTTPS /api/v1/...
    P->>A: proxy
    A->>A: request ID, logging, Helmet, body limit, rate limit
    A->>G: JWT auth, session check, tenant context, permissions
    G-->>A: ActorContext {userId, tenantId, membershipId, permissions, scope}
    A->>C: validated request
    C->>S: execute use case
    S->>D: authorization policy + business rules
    D-->>S: decision / domain changes
    S->>R: run with tenant transaction
    R->>DB: SET LOCAL app.tenant_id; SQL under RLS
    DB-->>R: rows
    S->>DB: outbox + audit in same transaction
    S-->>C: result
    C-->>B: { data } or list envelope / RFC 7807 error
```

### Request pipeline

1. **Proxy:** TLS termination, routing, security headers, request size limit.
2. **Middleware:** request ID generation/propagation, structured request logging,
   body parser limits, Helmet, rate limiting (Redis-backed).
3. **Authentication guard:** verifies access JWT signature, issuer, audience,
   expiry, token type; loads session and membership; rejects revoked sessions,
   suspended users/memberships, suspended tenants.
4. **Tenant guard:** ensures the token tenant matches the route context; rejects
   any client-supplied tenant identifier that differs from the token.
5. **Permissions guard:** checks required permissions from the permission catalog;
   accounts for role changes through cache versioning.
6. **Subscription guard (where configured):** enforces plan features and seat
   limits at write boundaries.
7. **Validation pipe:** Zod schemas from `packages/contracts`; unknown fields
   rejected; query params coerced and bounded.
8. **Controller:** maps HTTP to use-case input; no business logic.
9. **Application service:** performs resource-level policy checks, opens a
   tenant transaction (`SET LOCAL app.tenant_id`), runs domain logic, persists,
   writes audit and outbox rows.
10. **Response:** single resource `{ "data": ... }`; lists
    `{ "data": [...], "meta": {...} }`; errors use RFC 7807.

---

## 8. Multi-Tenancy Design

### Model

- **Shared database, shared schema, tenant discriminator.**
- `tenants` is the root tenant record. Every tenant-owned table has
  `tenant_id UUID NOT NULL REFERENCES tenants(id)`.
- Global tables are limited to `users`, `permissions`, and `plans`. A user is a
  global identity and can belong to multiple tenants through `memberships`.

### Tenant resolution

1. The access token contains the active `tenant_id` and `membership_id`.
2. Tenant context comes only from the verified token for authenticated business
   requests. Headers such as `X-Tenant-Id` are never trusted as authorization.
3. Tenant selection before login/at login is handled by dedicated auth endpoints
   that validate the user's active memberships and issue a token bound to the
   selected tenant.
4. `RequestContext` (AsyncLocalStorage) carries request ID, tenant ID, user ID,
   and membership ID for logging and audit; services also receive an explicit
   `ActorContext` argument for testability.

### Defense in depth

1. **Authentication scope:** JWT is bound to one tenant and one membership.
2. **Application scoping:** every repository call for a tenant-owned table
   includes `tenant_id` from `ActorContext`; repository methods do not accept a
   tenant ID from request payloads.
3. **PostgreSQL RLS:** enabled and forced on all tenant-owned tables:
   ```sql
   ALTER TABLE employees ENABLE ROW LEVEL SECURITY;
   ALTER TABLE employees FORCE ROW LEVEL SECURITY;
   CREATE POLICY tenant_isolation ON employees
     USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
     WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
   ```
4. **Transaction-local context:** `TenantPrismaService.run(tenantId, fn)` opens
   a transaction, executes `SELECT set_config('app.tenant_id', $1, true)`
   (`is_local = true`), and runs all queries inside that transaction. Session-level
   `SET` is forbidden. With transaction-mode pooling, the setting is discarded at
   transaction end, preventing tenant context from leaking across pooled
   connections.
5. **Restricted application role:** runtime connects as a non-owner role without
   `BYPASSRLS`; migrations run as a separate owner role.
6. **Tests:** a dedicated isolation suite attempts cross-tenant reads, writes,
   joins, bulk operations, exports, file downloads, and ID guessing with two
   seeded tenants and must fail closed for every case.

Read-only global reference data (`permissions`, `plans`) is intentionally not
tenant-scoped. Users are global; all user-facing data access still requires an
active membership.

### Tenant onboarding

Company registration creates, in one transaction:

- Tenant (slug, name, default timezone, currency, locale).
- Owner user (or links an existing user) and owner membership.
- Default system roles with permission sets and scopes.
- Tenant settings.
- Trial subscription record.
- Audit and outbox entries.

---

## 9. Authentication and Session Design

### Registration and invitations

- `POST /auth/register-company`: company name/slug, owner details, password.
- Invitations are created by authorized members (`membership:invite`), stored as
  hashed single-use tokens with expiry, and emailed. Accepting an invitation
  links an existing user or creates a new user, then creates the membership.
- Email verification tokens and password reset tokens are random (≥256 bits),
  stored hashed, single-use, and time-limited.
- Password policy: minimum length, Argon2id hashing with tuned memory/time
  parameters; passwords never logged.

### Login and tenant selection

- `POST /auth/login` verifies email/password with generic failure messages and
  rate limiting. Failed passwords increment per-account attempts; reaching
  `AUTH_MAX_FAILED_LOGIN_ATTEMPTS` (default 5) locks the account until
  `lockedUntil` (`AUTH_LOCKOUT_MINUTES`, default 15) and returns
  `429 ACCOUNT_LOCKED`. Successful login, email verification, and password reset
  clear failed-attempt/lockout state.
- Login requires `emailVerifiedAt` (checked before tenant-selection token issue
  and in `completeLogin`); unverified accounts receive `403 EMAIL_NOT_VERIFIED`.
  `POST /auth/resend-verification` invalidates prior unused verification tokens,
  creates a fresh 24-hour token, emits the email outbox event, and returns a
  generic response.
- Users with MFA enabled receive a short-lived `mfa_challenge` JWT (default 300s)
  instead of a session. `POST /auth/mfa/verify` verifies a TOTP code (RFC 6238,
  30s step, ±1 window, replay-safe via `mfaLastUsedStep`) or a one-time recovery
  code and then proceeds to tenant resolution/session creation; failed MFA
  attempts share the account lockout threshold. Enrollment requires confirming a
  live code; secrets are encrypted at rest and recovery codes are stored hashed.
  Management endpoints (`/auth/mfa/status`, `enroll`, `confirm`, `disable`,
  `recovery-codes/regenerate`) are authenticated; disable and regeneration
  require current password plus a second factor.
- If the user has one active membership, a session is created for it. If
  multiple memberships exist and no tenant was selected, the response returns
  selectable memberships and a short-lived tenant-selection token; the client
  calls `POST /auth/select-tenant` to create the tenant-bound session.
- Suspended users, memberships, or tenants cannot log in or refresh.

### Tokens

| Token | Format | Lifetime | Storage | Notes |
|---|---|---|---|---|
| Access | JWT (HS256 or ES256) | 15 minutes | Web memory only (never localStorage) | Claims: `sub`, `sid`, `tid`, `mid`, `typ=access`, `iss`, `aud`, `iat`, `exp`. |
| Refresh | Opaque 256-bit random | 7–30 days (configurable) | HttpOnly, Secure, SameSite=Lax cookie scoped to `/api/v1/auth`; hashed in `sessions` | Rotated on every refresh; token family tracked. |
| CSRF | Random token | Session lifetime | Non-HttpOnly cookie + `X-CSRF-Token` header | Required for cookie-authenticated endpoints (`/auth/refresh`, `/auth/logout`). |
| MFA challenge | JWT (`type=mfa_challenge`) | 5 minutes (configurable) | Response only, not persisted | Issued after valid password for MFA-enabled accounts; verified with TOTP/recovery code before session issuance. |

- Refresh rotation: presenting an already-rotated token revokes the token family
  and all sessions in that family, writes an audit/security event, and returns
  401.
- Session invalidation: logout revokes the session; password change/reset revokes
  all sessions for the user; suspension blocks session validation; role changes
  increment the membership permission version so cached permissions are reloaded
  and stale tokens are rejected or refreshed.
- Access token validation checks signature, expiry, issuer, audience, session
  active, membership active, user active, tenant active.
- `GET /auth/me` returns the effective session context, permissions, scopes, and
  feature flags for the UI.
- Cookies are first-party because the browser uses the same origin as the API
  (Caddy routing / dev rewrite). CORS is restricted to configured origins if
  separate origins are used.

---

## 10. Authorization Design

### RBAC

- Permission catalog is code-defined in `packages/contracts` and seeded into
  `permissions`. Identifiers use `resource:action`:
  - `employee:read`, `employee:create`, `employee:update`, `employee:delete`,
    `employee:terminate`, `compensation:read`, `compensation:manage`
  - `attendance:read`, `attendance:manage`, `attendance:approve`,
    `attendance:adjust`
  - `leave:request`, `leave:read`, `leave:approve`, `leave:reject`,
    `leave:manage`, `leave:policy:manage`
  - `payroll:read`, `payroll:configure`, `payroll:process`, `payroll:approve`,
    `payroll:finalize`, `payslip:read`, `payslip:read:self`
  - `document:read`, `document:upload`, `document:delete`, `document:manage`
  - `recruitment:*`, `onboarding:*`, `offboarding:*`, `performance:*`,
    `training:*`, `report:read`, `report:export`, `audit:read`,
    `settings:manage`, `subscription:manage`, `role:assign`, `membership:invite`
- Default tenant roles seeded as system roles: `owner`, `admin`, `hr_manager`,
  `payroll_officer`, `recruiter`, `manager`, `employee`. System roles cannot be
  deleted; their permission sets can be inspected. Custom roles are supported.
- The owner role always retains tenant administration; the last owner cannot be
  removed or demoted. Privilege escalation is prevented: actors cannot grant
  permissions or assign roles they do not hold or manage, and cannot modify
  their own roles to gain privileges.

### Data scope

Permissions answer "what action"; scope answers "on which records".

| Scope | Meaning |
|---|---|
| `SELF` | The actor's own employee record and self-service data. |
| `TEAM` | Employees in the actor's reporting subtree (recursive manager chain). |
| `DEPARTMENT` | Employees in the actor's department and descendant departments. |
| `LOCATION` | Employees at the actor's location. |
| `TENANT` | All employees in the tenant. |

- Each role has a scope; a membership's effective scope is the highest scope
  granted by its active roles.
- Every resource-level policy check receives `ActorContext` (user, tenant,
  membership, permissions, scope, linked employee) and the target resource.
- Examples:
  - An employee can read their own profile, payslips, attendance, leave, and
    documents; cannot read a peer's data even with the same role.
  - A manager with `employee:read` and `TEAM` scope sees direct and indirect
    reports, not peers or other departments.
  - HR with `TENANT` scope sees employee data, but compensation fields require
    `compensation:read`; payroll data requires `payroll:read`.
  - Recruiters cannot access payroll or employee compensation.
- Sensitive fields (salary, bank details, national ID, tax identifiers) are
  projected only when the caller holds the specific permission; otherwise they
  are omitted from responses, not merely hidden in the UI.

### Enforcement points

1. `@RequirePermissions(...)` guard on controllers.
2. Service-level `AccessPolicyService` checks for resource ownership/scope.
3. Repository tenant scoping plus RLS.
4. Field-level serializers/DTO projections.
5. Frontend visibility helpers for UX only; never trusted for security.

---

## 11. API Design

### Conventions

- Base path: `/api/v1`; OpenAPI at `/api/docs` (protected or disabled in
  production as configured).
- JSON only; dates ISO 8601 UTC; date-only fields `YYYY-MM-DD`; monetary amounts
  serialized as decimal strings (for example `"1250.50"`) to avoid floating
  point loss.
- Pagination: `page` (1-based, default 1), `pageSize` (default 20, max 100),
  `sort` (`field:asc,field2:desc`, whitelisted fields), `q` for search, and
  resource filters. Large audit/activity lists may support cursor pagination.
- Response envelopes:
  - Single: `{ "data": { ... } }`
  - List: `{ "data": [...], "meta": { "page": 1, "pageSize": 20, "total": 42, "totalPages": 3 } }`
- Errors: RFC 7807 problem details with stable `code`, field errors, and
  `requestId`; no stack traces or SQL in production.
- Idempotency: `Idempotency-Key` header supported on critical mutations
  (payroll processing/approval/finalization, leave decisions, attendance
  adjustments, document upload finalization). Stored per tenant with request
  hash and response for 24 hours.
- Concurrency: mutable aggregates carry a `version`; updates accept expected
  version and return 409 on conflict. Critical state transitions also use row
  locks and unique constraints.
- Rate limits: route-class based (auth stricter, general API, uploads, exports),
  Redis-backed, keyed by IP and authenticated user.
- CORS: disabled for same-origin deployment; allowlist only if a separate origin
  is configured.

### Endpoint groups (high level)

| Area | Representative endpoints |
|---|---|
| Auth | `/auth/register-company`, `/auth/login`, `/auth/mfa/verify`, `/auth/select-tenant`, `/auth/refresh`, `/auth/logout`, `/auth/verify-email`, `/auth/resend-verification`, `/auth/forgot-password`, `/auth/reset-password`, `/auth/accept-invitation`, `/auth/me`, `/auth/mfa/status`, `/auth/mfa/enroll`, `/auth/mfa/confirm`, `/auth/mfa/disable`, `/auth/mfa/recovery-codes/regenerate` |
| Tenants/Settings | `/tenants/current`, `/settings`, `/settings/organization` |
| Members/Roles | `/members`, `/invitations`, `/roles`, `/permissions`, `/roles/:id/permissions` |
| Organization | `/departments`, `/positions`, `/locations`, `/holidays` |
| Employees | `/employees`, `/employees/:id`, `/employees/:id/history`, `/employees/:id/transfers`, `/employees/:id/promotions`, `/employees/:id/terminate`, `/employees/:id/contacts`, `/employees/:id/bank-accounts`, `/employees/:id/documents` |
| Schedules | `/work-schedules`, `/work-schedules/:id`, `/work-calendar` |
| Attendance | `/attendance/check-in`, `/attendance/check-out`, `/attendance/sessions`, `/attendance/summaries`, `/attendance/adjustments`, `/attendance/reports` |
| Leave | `/leave/types`, `/leave/policies`, `/leave/balances`, `/leave/requests`, `/leave/requests/:id/submit`, `/leave/requests/:id/approve`, `/leave/requests/:id/reject`, `/leave/requests/:id/cancel`, `/leave/ledger` |
| Payroll | `/payroll/components`, `/payroll/structures`, `/payroll/assignments`, `/payroll/tax-policies`, `/payroll/pension-policies`, `/payroll/rule-versions`, `/payroll/periods`, `/payroll/runs`, `/payroll/runs/:id/calculate`, `/payroll/runs/:id/approve`, `/payroll/runs/:id/finalize`, `/payroll/adjustments`, `/payslips` |
| Recruitment | `/recruitment/jobs`, `/recruitment/candidates`, `/recruitment/applications`, `/recruitment/interviews`, `/recruitment/offers`, `/recruitment/offers/:id/hire` |
| Onboarding/Offboarding | `/onboarding/templates`, `/onboarding/instances`, `/offboarding/instances`, `/offboarding/instances/:id/exit-interview`, `/offboarding/instances/:id/final-settlement`, `/offboarding/instances/:id/final-settlement/adjustments/:adjustmentId` |
| Performance | `/performance/cycles`, `/performance/goals`, `/performance/reviews` |
| Training | `/training/courses`, `/training/sessions`, `/training/enrollments`, `/training/certificates` |
| Documents | `/documents`, `/documents/upload`, `/documents/:id/download`, `/documents/:id`, `/documents/:id/access-logs` |
| Notifications | `/notifications`, `/notifications/:id/read`, `/notifications/preferences` |
| Reports | `/reports/dashboard`, `/reports/:report`, `/reports/exports`, `/reports/exports/:id` |
| Audit | `/audit-logs` |
| Subscriptions | `/subscriptions/current`, `/plans`, `/subscriptions/invoices` |

Swagger is generated from the same Zod contracts used for validation so request
and response documentation matches runtime behavior.

---

## 12. Frontend Architecture

### Routing and rendering

- Next.js App Router with route groups `(auth)` and `(app)`.
- Server components render layouts, shells, and initial metadata; client
  components handle forms, tables, dialogs, charts, and mutations.
- TanStack Query manages server state, caching, invalidation, and retries for
  idempotent reads. Query keys are tenant-scoped and include filters.
- URL query parameters hold table state (page, sort, filters, search) so views
  are shareable and survive refresh.
- No global client state library is added unless a concrete need is proven; the
  session/permission context is a focused React context.

### Planned routes

| Area | Routes |
|---|---|
| Auth | `/login`, `/register`, `/forgot-password`, `/reset-password`, `/verify-email`, `/accept-invitation`, `/select-tenant` |
| Dashboard | `/dashboard` (role-aware widgets and shortcuts) |
| Organization | `/organization/departments`, `/organization/positions`, `/organization/locations`, `/organization/schedules`, `/organization/holidays` |
| Employees | `/employees`, `/employees/new`, `/employees/[id]` with tabs: overview, employment, compensation, documents, attendance, leave, performance, training |
| Attendance | `/attendance/me`, `/attendance/team`, `/attendance/summaries`, `/attendance/adjustments`, `/attendance/reports` |
| Leave | `/leave/me`, `/leave/requests`, `/leave/policies`, `/leave/balances`, `/leave/ledger` |
| Payroll | `/payroll/structure`, `/payroll/assignments`, `/payroll/periods`, `/payroll/runs`, `/payroll/runs/[id]`, `/payroll/payslips`, `/payroll/adjustments` |
| Recruitment | `/recruitment/jobs`, `/recruitment/candidates`, `/recruitment/applications`, `/recruitment/interviews`, `/recruitment/offers` |
| Onboarding/Offboarding | `/onboarding`, `/onboarding/[id]`, `/offboarding`, `/offboarding/[id]` |
| Performance | `/performance/cycles`, `/performance/goals`, `/performance/reviews` |
| Training | `/training/courses`, `/training/sessions`, `/training/enrollments` |
| Documents | `/documents`, document detail dialog/page |
| Reports | `/reports` with report catalog and export history |
| Notifications | Notification center and preferences (bell menu + `/notifications`) |
| Settings | `/settings/profile`, `/settings/security`, `/settings/organization`, `/settings/members`, `/settings/roles`, `/settings/subscription`, `/settings/audit-logs` |

### Role-aware experience

Navigation and actions are shown/hidden based on permissions returned by
`/auth/me`, but every API call is authorized server-side. Distinct home
widgets and quick actions are provided for owner/admin, HR, payroll officer,
recruiter, manager, and employee. A manager sees team attendance, leave
approvals, and reviews; an employee sees self-service check-in, leave request,
payslips, documents, and goals.

### Reusable UI patterns

- `DataTable` built on TanStack Table: server pagination/sorting/filtering,
  column visibility, row actions, loading skeleton, empty state, error state.
- `Form` wrapper: React Hook Form + shared Zod resolver, server field errors,
  unsaved-changes guard, submit/disable states, success/error toasts.
- `ConfirmDialog` for destructive and irreversible actions (finalize payroll,
  terminate employee, delete role).
- `PageHeader`, `FilterBar`, `EmptyState`, `ErrorState`, `PermissionGate`,
  `StatusBadge`, `MoneyDisplay`, `DateDisplay` (tenant timezone).
- Charts via Recharts with accessible summaries and empty/loading states.
- Dialogs/sheets for detail without losing list context; full pages for complex
  workflows.

### API client

- `lib/api/client.ts`: base fetch wrapper, `credentials: "include"` where needed,
  bearer access token injection from memory, single-flight refresh on 401,
  normalized errors, request cancellation, pagination helpers.
- One retry maximum for idempotent GET requests on network/5xx errors; no
  automatic retries for mutations unless idempotency keys are used.
- All request/response types come from `packages/contracts`.
- Frontend does not duplicate business rules such as payroll calculation, leave
  balance policy, or permission decisions.

### UI quality

- Accessible components (keyboard navigation, focus management, labels, ARIA,
  contrast, reduced motion).
- Loading, empty, error, and forbidden states for every page.
- No dead buttons or placeholder data in production; empty states explain what
  to do next.
- Consistent tenant-aware formatting for dates, times, numbers, and currency.

---

## 13. Background Processing and Events

### Queues (BullMQ on Redis)

| Queue | Purpose |
|---|---|
| `email` | Transactional emails (verification, reset, invitations, notifications, payslips). |
| `notifications` | In-app notification fan-out and prefs. |
| `payroll` | Payroll calculation by run/employee, payslip generation. |
| `reports` | Async report exports and large aggregations. |
| `attendance` | Absence detection, daily summary finalization, overtime recalculation. |
| `documents` | Optional malware scan, checksum verification, retention cleanup. |
| `maintenance` | Expired token/session/idempotency cleanup, audit hash verification. |

- **Worker process:** `apps/api/src/worker.ts` uses the same modules and
  application services as the API but runs a NestJS standalone application
  context. The API process enqueues jobs; workers execute them. In development
  both can run under separate commands.
- **Outbox:** business changes and event rows commit atomically. A relay
  publishes unprocessed outbox rows to BullMQ with retries, marks them processed,
  and supports idempotent consumers keyed by event ID. This prevents lost side
  effects when Redis is unavailable at commit time.
- **Reliability:** exponential backoff, maximum attempts, dead-letter handling,
  job status visibility for admins, and structured failure logs. Schedulers use
  Redis locks so multiple replicas do not double-run cron tasks.
- **Failure behavior:** core transactional writes do not depend on Redis. If
  Redis is down, outbox rows accumulate, async work is delayed, and health
  readiness reports degraded; authentication still works through PostgreSQL
  sessions. Rate limiting behavior is configurable fail-closed for auth and
  fail-open with logging for non-critical reads.

---

## 14. Files and Document Storage

- Private S3-compatible bucket (MinIO in development); no public objects.
- Upload path: authenticated multipart request to the API. The API validates
  size, MIME allowlist, extension, magic bytes/content type, computes SHA-256,
  stores the object under a randomized key
  `tenant/{tenantId}/{category}/{uuid}`, and records metadata.
- Every upload is scanned synchronously by the configured scanner
  (`MALWARE_SCANNER=builtin|clamav|disabled`): clean files are stored under the
  normal key as `ACTIVE`/`CLEAN`; infected files are stored under a
  `quarantine/` prefix as `QUARANTINED`/`INFECTED` and cannot be downloaded;
  scanner failures fail closed by default (`MALWARE_SCAN_FAIL_CLOSED=true`).
  `clamav` mode streams to an external ClamAV daemon via INSTREAM.
- Download path: authorize the caller against the document's tenant, category,
  visibility, and employee relationship, then issue a short-lived presigned GET
  or stream the object with `Content-Disposition: attachment`. Access is
  audited. HTML/SVG active content is never served inline.
- Limits and retention are configurable per tenant plan and category. Deletion
  is soft-delete plus scheduled storage cleanup; audit metadata is retained.
- Documents are linked to employees, candidates, offers, payslips, training
  certificates, and offboarding records by document ID.

---

## 15. Payroll Engine Architecture

Payroll is the highest-risk domain and is isolated as a pure calculation core.

1. **Configuration:** salary components (earnings, deductions, employer
   contributions), structures, employee assignments, overrides, tax policies,
   pension policies, overtime rules, and payroll settings.
2. **Versioning:** rule sets are published as immutable `payroll_rule_versions`
   with effective dates. A run records the rule version and input snapshot used.
   Editing configuration creates a new version; it never mutates a finalized
   run.
3. **Inputs:** employee assignment, base salary, approved attendance summaries,
   overtime, approved paid/unpaid leave, one-off adjustments/bonuses, tax and
   pension policies, loan/advance deductions if configured, and currency.
4. **Calculation:** a pure domain engine using `Decimal` arithmetic only:
   - Evaluate components in defined order with fixed/percentage/formula rules.
   - Prorate by payable days/hours per policy.
   - Apply overtime multipliers.
   - Apply pre-tax and post-tax deductions in policy order.
   - Compute taxable base, tax brackets, pension employee/employer shares.
   - Apply caps, floors, and rounding at defined points.
   - Produce per-component lines plus gross, total deductions, net pay, and
     employer cost.
5. **Execution:** calculation runs asynchronously per payroll run; each
   `payroll_run_employee` is idempotent per run and can be retried. The run
   stores status, progress, and failure details.
6. **State machine:** `DRAFT → OPEN → CALCULATING → CALCULATED → PENDING_APPROVAL
   → APPROVED → FINALIZED → PAID` with explicit cancel/reopen rules. Approval
   and finalization are separated; the approver cannot be the calculator if
   policy requires separation of duties.
7. **Finalization:** writes immutable snapshots (employee, assignment, rules,
   inputs, lines, totals, currency, rounding) and generates payslip records.
   Finalized runs are never silently recalculated. Corrections happen through
   adjustment runs or reversal/re-run with audit trail.
8. **Payslips:** generated from snapshots as PDFs (or rendered from stored
   snapshot) and stored privately; employees access only their own.
9. **Verification:** independent calculation fixtures, golden test cases,
   property-based checks for invariants (net = gross - employee deductions,
   totals equal sum of lines), and concurrency tests for finalization.

Jurisdiction-specific tax and pension rules await the SRS. The engine is
configurable so rules are data/version-driven rather than hardcoded.

---

## 16. Leave and Attendance Consistency

### Leave

- Balances are derived from a transactional ledger (`leave_ledger`) and cached
  in `leave_balances` for fast reads. Every accrual, usage, adjustment,
  carryover, and expiry writes a ledger row with `balance_after`.
- Submit/approve/reject/cancel operations run in a transaction, lock the balance
  row (`SELECT ... FOR UPDATE`), validate policy and overlap, update
  `pending_days`/`used_days`, and append ledger entries.
- Concurrency: unique request/approval constraints, optimistic version checks,
  idempotency keys on decisions, and a PostgreSQL exclusion constraint prevent
  overlapping active requests for the same employee.
- Leave days are materialized per date (`leave_request_days`) so partial days,
  holidays, and working-day calculations are explicit and auditable.
- Approval workflow is policy-driven (single or multi-step); SRS defines the
  exact approval chains.

### Attendance

- Check-in creates an active session. A partial unique index
  `(tenant_id, employee_id) WHERE check_out_at IS NULL` guarantees at most one
  active session per employee, even under concurrent requests.
- Check-out closes the active session in a transaction, computes worked
  minutes, and updates the daily summary asynchronously or synchronously.
- Daily summaries store scheduled, worked, overtime, and status values per
  employee/work date. A scheduled job detects absences using the tenant
  timezone and work calendar.
- Adjustments require reason and approval; original and adjusted values are
  both retained.
- Approved leave is consumed by attendance through the leave public query/event
  to classify days as leave rather than absence.

---

## 17. Security Architecture

### Controls

| Area | Control |
|---|---|
| Authentication | Argon2id; generic login errors; IP rate limits; per-account failed-login lockout; enforced email verification with resend; TOTP MFA with encrypted secrets, replay protection, hashed recovery codes, and tenant `features.requireMfa` policy; session listing/revocation (single and all-others); session binding; refresh rotation with reuse detection; immediate revocation. |
| Authorization | Backend permission guards; resource-level policy checks; data scopes; field-level projection; no frontend-only security. |
| Tenant isolation | JWT tenant binding; repository scoping; forced RLS; transaction-local tenant setting; isolation test suite. |
| Input | Zod validation on every endpoint; whitelisting; bounded pagination; no `any`; strict TypeScript. |
| Injection | Prisma parameterized queries; raw SQL only for migrations/policies/CTEs with bound parameters; no string interpolation of user input. |
| XSS | React escaping; no unsafe HTML; strict CSP; sanitize any rich content; uploads never served inline. |
| CSRF | Bearer access tokens for business calls; refresh/logout cookies SameSite=Lax + Secure + Origin check + double-submit CSRF token. |
| Uploads | Private bucket; size limits; MIME/extension/magic-byte validation; randomized keys; synchronous heuristic/ClamAV malware scan with quarantine and fail-closed default; content-disposition attachment. |
| Sensitive data | Field-level encryption (AES-256-GCM via `CryptoService`) for bank accounts and national IDs; key versioning; secrets only in env/secret manager. |
| Logging | Structured logs with redaction of passwords, tokens, cookies, authorization headers, and PII; request IDs. |
| Audit | Append-only table; DB permissions forbid update/delete for runtime role; hash chain per tenant; restricted audit access. |
| Rate limiting | Redis-backed limits by route class and actor; brute-force protection. |
| Headers | Helmet, HSTS, CSP, frame-ancestors none, referrer policy, no sniff. |
| Dependencies | Lockfile, frozen installs in CI, audit and image scanning, secret scanning. |
| Errors | RFC 7807; no stack traces, SQL, or internal identifiers leaked in production. |

### Threat checklist (mapped to tests)

1. Cross-tenant access (API, joins, exports, files). 2. Unauthorized employee
access and IDOR. 3. Unauthorized payroll/payslip access. 4. Unauthorized role
changes. 5. Privilege escalation. 6. Refresh token reuse. 7. Expired tokens.
8. Invalid/revoked sessions. 9. Malicious uploads. 10. Unauthorized document
downloads. 11. SQL injection. 12. XSS. 13. CSRF where applicable. 14. Rate-limit
bypass. 15. Concurrent business operations. 16. Sensitive data exposure.
17. Audit log integrity. 18. Insecure direct object references.

Each item has at least one automated negative test in the security suite and a
manual review checklist in `docs/SECURITY.md` during Phase 9.

---

## 18. Audit, Observability, and Operations

### Audit

- `audit_logs` stores tenant, actor, action, entity type/id, redacted diff,
  request ID, IP/user agent (optional), timestamp, and hash chain fields.
- Written by an interceptor for HTTP mutations and by application services for
  security-relevant events (login, token reuse, role changes, payroll
  finalization, document access).
- No passwords, tokens, secrets, full bank numbers, or unnecessary PII in
  before/after diffs.

### Logging and monitoring

- Structured JSON logs (pino) with request ID, tenant ID, user ID, route,
  status, latency; redaction configured.
- Health endpoints:
  - `GET /health/live` — process liveness.
  - `GET /health/ready` — PostgreSQL, Redis, S3 connectivity; queue health.
- Metrics: HTTP latency/error counts, DB pool, queue depth, failed jobs, outbox
  lag, payroll run duration, login failures. Exposed on a protected `/metrics`
  endpoint.
- Optional Compose `observability` profile with Prometheus and Grafana for local
  verification; production integrates with the hosting platform.
- Alerts: error rate, p95 latency, queue backlog/dead letters, outbox lag,
  backup failures, disk usage, DB connections.

### Deployment

- Local: `docker compose up` with PostgreSQL, Redis, MinIO, Mailpit, API,
  worker, web, Caddy.
- Reference production: container images behind Caddy, managed PostgreSQL with
  PITR, managed Redis, S3 bucket with versioning, SMTP provider. Multiple API
  and worker replicas.
- Migrations run as a one-off job before rollout, using `prisma migrate deploy`;
  no automatic destructive migration on app start.
- Backups: automated daily full backups plus WAL/PITR; S3 versioning; documented
  restore runbook and periodic restore drills.
- Zero-downtime changes follow expand/contract migrations; rollback is
  forward-fix or restore from backup for destructive changes.
- Graceful shutdown drains HTTP requests and BullMQ jobs.

---

## 19. Testing Strategy

| Layer | Tools | Scope |
|---|---|---|
| API unit | Jest | Domain logic: payroll calculations, leave accrual, schedules, policies, validators; no DB. |
| API integration | Jest + Supertest + real PostgreSQL/Redis | Use cases, repositories, transactions, RLS, migrations, queues, storage adapter with MinIO or test double. |
| Authorization | Jest + Supertest | Permission matrix, data scopes, field redaction, session revocation, tenant isolation, privilege escalation. |
| Concurrency | Jest + real DB | Duplicate attendance, duplicate leave approvals, payroll finalization races, unique constraints. |
| Web | Vitest + React Testing Library + MSW + axe | Components, forms, validation, navigation, permission visibility, loading/empty/error states, accessibility. |
| E2E | Playwright + Compose stack | The 22 mandatory workflows plus cross-tenant rejection. |
| Failure injection | Jest/integration | Redis unavailable, storage failure, DB constraint errors, queue failure/retry. |
| Performance | k6 or equivalent | Basic load profile for lists, attendance, payroll calculation queue; report real numbers. |

- Coverage targets: ≥85% overall lines for API and web; ≥95% for payroll engine,
  leave balance, auth, and tenancy modules; no critical path untested.
- Test data is deterministic via factories, unique keys, and injected clocks.
- CI executes lint, typecheck, unit, integration, build, E2E, and security scans;
  failures block merge.
- Test execution evidence is recorded in traceability and `docs/TESTING.md`.

---

## 20. CI/CD and Environments

- GitHub Actions workflows:
  1. `ci.yml`: install with frozen lockfile, lint, typecheck, unit tests, build.
  2. `integration.yml`: PostgreSQL + Redis services, migrations, integration and
     isolation suites, concurrency tests.
  3. `e2e.yml`: bring up Compose, migrate, seed E2E fixtures, run Playwright.
  4. `security.yml`: dependency audit, secret scan, Trivy image scan, optional
     CodeQL.
  5. `migrations.yml`: Prisma validate and drift check against a shadow DB.
  6. `docker.yml`: build and publish API/worker/web images on main/tags.
- Environments: local, CI, staging, production. Configuration is environment
  based; `.env.example` contains placeholders only. Production secrets live in
  GitHub Environments or the platform secret manager.
- Required status checks and protected main branch.
- Release process: version tag, changelog, docs update, migration plan, backup
  verification, deployment, smoke test, and final report update.

---

## 21. Key Architecture Decisions (ADRs)

| ID | Decision | Rationale | Consequences |
|---|---|---|---|
| ADR-001 | Modular monolith with explicit module boundaries | Matches team/stack constraints; avoids distributed-system overhead while keeping domains separable | Requires discipline and automated boundary checks; modules can be extracted later if needed |
| ADR-002 | pnpm workspace + Turborepo | Efficient monorepo dependency management and cached tasks | CI/tooling setup in Phase 0; contributors use pnpm |
| ADR-003 | Shared database, shared schema, `tenant_id` + forced RLS | Strong isolation without per-tenant databases | Every tenant table needs policy and tests; migrations must manage policies |
| ADR-004 | Shared Zod contracts in `packages/contracts` | Single source of truth for API validation, types, and Swagger | Both apps depend on contracts; schema changes are coordinated |
| ADR-005 | Access JWT in memory + rotating opaque refresh cookie | Limits token theft impact; immediate revocation via sessions | Requires refresh logic and CSRF protection for cookie endpoints |
| ADR-006 | Transactional outbox + BullMQ | Reliable async side effects; Redis outage does not lose work | Outbox relay and idempotent consumers required |
| ADR-007 | Separate API and worker entrypoints, same codebase | Prevents CPU-heavy payroll jobs from blocking HTTP | Two processes to deploy; shared module code |
| ADR-008 | Prisma + raw SQL migrations for RLS/constraints/CTEs | Type-safe CRUD plus database-enforced integrity Prisma cannot express | Migrations must be reviewed carefully; schema drift checks in CI |
| ADR-009 | Private S3 via API-mediated upload and authorized download | Strong validation and access control | API handles upload bandwidth; limits configured |
| ADR-010 | Decimal strings in JSON, `numeric`/Decimal in DB | Prevents floating point errors in money | All consumers treat money as decimal strings |
| ADR-011 | PostgreSQL RLS as defense in depth with transaction-local context | Protects against application scoping bugs and pool leakage | Requires non-owner runtime role and transaction wrapper |
| ADR-012 | Pure payroll calculation core with immutable rule versions | Testability, auditability, correctness | Initial engine design effort; rule configuration UI required |

---

## 22. Risks and Open Questions

| Item | Status | Needed before |
|---|---|---|
| Complete SRS | **BLOCKED — not supplied** | Final scope, requirement IDs, acceptance criteria |
| Payroll jurisdiction, tax brackets, pension rules, rounding/proration rules | Open | Payroll implementation sign-off |
| Leave types, accrual, carryover, approval chains, holiday policy | Open | Leave implementation sign-off |
| Subscription billing provider and invoice behavior | Open | Subscriptions phase |
| Email provider and sender domain | Open | Deployment |
| File size limits, allowed types, retention periods | Open | Documents phase |
| Target production platform (VM/Compose vs Kubernetes vs PaaS) | Open | Deployment phase |
| Multi-currency and localization scope | Open | Payroll/settings design finalization |
| MFA scope | Optional user-level TOTP implemented; tenant policy/WebAuthn/SSO remain future scope | Security review |
| Whether API and web will be served from one domain | Assumed yes via Caddy | Phase 0 |
| Team size and calendar constraints | Unknown | Estimate refinement |

---

## 23. Approval Gate

Architecture approval is required before Phase 0 implementation. The following
decisions are requested:

1. Modular monolith with pnpm/Turborepo workspace and shared contracts.
2. Shared PostgreSQL schema with `tenant_id` plus forced RLS, transaction-local
   tenant context, and non-owner runtime role.
3. Access JWT in memory plus rotating refresh token in an HttpOnly cookie.
4. Permission + data-scope authorization model with field-level protection.
5. Same-origin browser-to-API topology through Caddy, with API and worker
   entrypoints from the same codebase.
6. Private S3 storage with API-mediated uploads and authorized downloads.
7. Transactional outbox plus BullMQ for asynchronous work.
8. Payroll engine based on immutable rule versions, Decimal arithmetic, and
   finalized snapshots.
9. Phased delivery in `docs/IMPLEMENTATION_PLAN.md`.
10. Proceeding with the master prompt as the requirements baseline until the SRS
    is supplied, or waiting for the SRS before implementation.

**No implementation begins until this architecture is approved.**
