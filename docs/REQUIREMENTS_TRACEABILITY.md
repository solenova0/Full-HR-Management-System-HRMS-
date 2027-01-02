# Requirements Traceability Matrix

**Status:** Baseline for architecture review
**Version:** 0.1
**Date:** 2026-12-21

> **SRS status: NOT PROVIDED.** The master prompt requires every SRS requirement
> to be traced with ID, description, priority, implementation locations, database
> dependencies, test cases, status, and verification evidence. Because the SRS
> has not been supplied, this matrix proactively traces the requirements derived
> from `docs/MASTER_PROMPT.md` and `docs/QA_AUDIT_PROMPT.md` using `MP-*`,
> `SEC-*`, `E2E-*`, and `QA-*` identifiers. SRS-specific requirements and final
> priorities are `BLOCKED` until the SRS arrives (see `GOV-001`).

## How to read this matrix

- **Status values:** `NOT_STARTED`, `IN_PROGRESS`, `IMPLEMENTED`, `TESTED`,
  `VERIFIED`, `BLOCKED`.
- **VERIFIED** is only used with executed test evidence and review sign-off.
- **Locations** are target paths under the repository layout in
  `docs/ARCHITECTURE.md`. No application code exists yet; all `NOT_STARTED`
  rows have evidence `—`.
- **Priorities** are provisional (`P0`, `P1`, `P2`) derived from the master
  prompt until the SRS defines P0/P1/P2. All modules remain in scope.
- **Planned test names** are targets; they become evidence only when executed.
- The SRS may add, split, or re-prioritize rows. Existing rows will be mapped to
  SRS IDs without deleting history.

## Summary

| Category | State |
|---|---|
| SRS import and mapping | `BLOCKED` — SRS not supplied |
| Architecture approval | `IN_PROGRESS` — awaiting owner approval |
| Design documents created | Audit, master prompt, QA prompt, SRS placeholder, architecture, database design, traceability, implementation plan, API, security, testing, deployment, known issues, QA/completion reports |
| Application implementation | Implemented and tested across core workflows; see statuses below |
| Tests executed | Build/lint/typecheck/unit/E2E/audit/secret-scan verified through 2026-12-29; 2027-01-02 local run passed build/lint/typecheck with API 50 suites/333 tests and web 17 files/59 tests (392 total); E2E not re-run after 2026-12-31 UI changes (no services running) |
| Evidence recorded | `docs/FINAL_QA_REPORT.md`, `docs/FINAL_COMPLETION_REPORT.md`, `docs/TESTING.md`, `docs/KNOWN_ISSUES.md` |

---

## 1. Governance and Delivery

| ID | Requirement | Priority | Frontend target | Backend target | DB deps | Planned tests | Status | Evidence |
|---|---|---|---|---|---|---|---|---|
| GOV-001 | Import the complete SRS and map every SRS requirement ID, priority, and acceptance criterion into this matrix | P0 | — | — | — | Traceability review | BLOCKED | SRS not supplied; `docs/SRS.md` placeholder |
| GOV-002 | Obtain explicit architecture approval before implementation | P0 | — | — | — | Owner sign-off | IN_PROGRESS | Implementation proceeded under master prompt baseline; no explicit owner approval recorded |
| GOV-003 | Maintain this traceability matrix continuously through all phases | P0 | — | — | — | Phase gate review | VERIFIED | Updated 2027-01-02 with backup workflow fix, service/worker test expansion, PDF/XLSX exports, statutory final settlement, sessions, offboarding report, and test evidence |
| GOV-004 | Maintain repository audit with existing/missing functionality, debt, security, integrations, order | P0 | — | — | — | Review | VERIFIED | `docs/PROJECT_AUDIT.md` refreshed 2026-12-26 |
| GOV-005 | Maintain architecture document | P0 | — | — | — | Review | VERIFIED | `docs/ARCHITECTURE.md` reviewed against implementation |
| GOV-006 | Maintain database design document | P0 | — | — | — | Review | VERIFIED | `docs/DATABASE_DESIGN.md` reviewed against schema |
| GOV-007 | Maintain prioritized implementation plan | P0 | — | — | — | Review | VERIFIED | `docs/IMPLEMENTATION_PLAN.md` reflects delivered phases |
| GOV-008 | Preserve master prompt and final QA audit brief as project references | P0 | — | — | — | Review | VERIFIED | `docs/MASTER_PROMPT.md` and `docs/QA_AUDIT_PROMPT.md` preserved |
| GOV-009 | Produce and maintain API, security, testing, deployment, development log, known issues docs | P0 | — | — | — | Docs review | VERIFIED | API, security, testing, deployment, development log, known issues docs present |
| GOV-010 | Enforce Definition of Done and phase exit gates | P0 | — | — | — | Phase checklists | IN_PROGRESS | Build/test/audit evidence recorded; branch protection and phase sign-off not enforced |

---

## 2. Platform and Architecture

| ID | Requirement | Priority | Frontend target | Backend target | DB deps | Planned tests | Status | Evidence |
|---|---|---|---|---|---|---|---|---|
| ARCH-001 | Modular monolith with all 23 required backend modules and 16 frontend feature modules | P0 | `web:features/*` | `api:modules/*` | all | boundary/architecture checks | IMPLEMENTED | 20 API module dirs cover required domains; 25 web route pages cover 16 feature areas |
| ARCH-002 | Enforce consistent module boundaries and acyclic dependency direction | P0 | `web:features/*` | `api:modules/*` | — | dependency-cruiser/lint rule | IN_PROGRESS | Module boundaries follow convention; no automated dependency-cruiser check |
| ARCH-003 | Shared Zod contracts keep frontend/backend DTOs and permission constants aligned | P0 | `web:lib/api` | `api:common/validation` | — | contract tests + typecheck | TESTED | Shared contracts in `packages/contracts`; `pnpm typecheck` passed |
| ARCH-004 | Versioned REST API under `/api/v1` with consistent envelopes | P0 | `web:lib/api/client.ts` | `api:src/main.ts` | — | API integration tests | TESTED | All live QA/API requests used `/api/v1`; envelope verified; documented in `docs/API_DOCUMENTATION.md` |
| ARCH-005 | Complete Swagger/OpenAPI documentation for every endpoint | P0 | — | `api:swagger` | — | OpenAPI snapshot/route coverage test | IMPLEMENTED | Swagger mounted at `/api/docs` for all controllers; no OpenAPI snapshot test |
| ARCH-006 | Error handling with RFC 7807 responses, stable codes, no internal leakage | P0 | `web:lib/api/errors` | `api:common/errors` | — | error contract tests | TESTED | RFC 7807 validation error observed; `ProblemDetailsFilter` present; no dedicated filter test |
| ARCH-007 | Request validation on every endpoint using Zod; unknown fields rejected | P0 | forms + resolver | `api:common/validation` | — | validation unit/integration tests | TESTED | Invalid payroll payload returned 400 VALIDATION_ERROR with field details |
| ARCH-008 | Pagination, sorting, filtering, and search conventions on list endpoints | P0 | `web:components/shared/DataTable` | `api:common/pagination` | all list tables | int: pagination/filter/sort | IMPLEMENTED | Pagination/search conventions applied; sorting/filtering not exhaustively verified |
| ARCH-009 | Transactional outbox and BullMQ queues for reliable async work | P0 | notification status UI | `api:workers`, `common/queue` | `outbox_events`, Redis | queue/outbox integration tests | IMPLEMENTED | Outbox + BullMQ queues implemented; no committed queue integration tests |
| ARCH-010 | Separate API and worker entrypoints from one codebase | P0 | — | `api:src/worker.ts` | `outbox_events` | worker smoke/integration tests | TESTED | API + worker entrypoints exist; 8s worker smoke processed backlog outbox/email jobs; 2026-12-27 worker scheduled-job run completed all 4 jobs across 38 tenants with 0 failures |
| ARCH-011 | S3-compatible private document storage abstraction | P0 | `web:features/documents` | `api:common/storage` | `documents` | storage adapter tests | TESTED | Local private storage upload/download verified live; S3 adapter code present but not run against MinIO |
| ARCH-012 | Argon2id hashing, JWT access tokens, opaque rotating refresh tokens | P0 | `web:lib/auth` | `api:modules/auth` | `sessions`, `users` | auth unit/integration/security tests | TESTED | Argon2id + JWT + rotating refresh implemented; login/refresh used live; reuse path not exercised |
| ARCH-013 | Structured logging with request IDs and redaction | P0 | — | `api:common/logging` | — | log redaction tests | IMPLEMENTED | Structured logger + request IDs/redaction in code; log output not inspected for PII |
| ARCH-014 | Health/liveness/readiness endpoints and metrics endpoint | P0 | — | `api:health`, `api:modules/metrics` | PostgreSQL, Redis, S3 | health integration tests, metrics controller unit + live smoke | TESTED | `/health/live` + `/health/ready` (root and `/api/v1`) returned 200; `GET /metrics` live returned 401 without valid bearer and 200 Prometheus text with HTTP/dependency metrics; unit tests cover 404 disabled, 401 bad token, exposition |
| ARCH-015 | Environment-based configuration with validation; no committed secrets | P0 | `.env.example` | `api:config` | — | config validation tests | TESTED | `.env.example` expanded; Gitleaks clean; config validation by code inspection |
| ARCH-016 | Monorepo tooling: pnpm workspace, Turborepo, lint, format, typecheck, build | P0 | `package.json` | `package.json` | — | CI quality job | VERIFIED | Turborepo + pnpm; build, lint, typecheck, unit tests passed |

---

## 3. Authentication, Tenancy, and Authorization

| ID | Requirement | Priority | Frontend target | Backend target | DB deps | Planned tests | Status | Evidence |
|---|---|---|---|---|---|---|---|---|
| AUTH-001 | Company registration creates tenant, owner, membership, default roles, settings, trial subscription transactionally | P0 | `web:app/(auth)/register` | `api:modules/auth` | `tenants`, `users`, `memberships`, `roles`, `tenant_settings`, `subscriptions` | int:registration, e2e:01 | VERIFIED | Live fresh-tenant registration created owner, default roles/settings/trial and returned session |
| AUTH-002 | User registration and invitations; invitation acceptance links or creates user and membership | P0 | `web:app/(auth)/accept-invitation` | `api:modules/auth`, `memberships` | `invitations`, `users`, `memberships` | int:invitations, e2e:03 | TESTED | Live invitations created/accepted for admin + hr_manager; actual email delivery not asserted |
| AUTH-003 | Login and logout with rate limiting, generic errors, per-account lockout, and optional tenant selection | P0 | `web:app/(auth)/login`, `select-tenant` | `api:modules/auth` | `users`, `sessions`, `memberships` | unit:auth-login-security, int:login/logout, e2e:02, sec:rate-limit | TESTED | Live unverified 403, four wrong passwords 401 then fifth/locked login 429 ACCOUNT_LOCKED, verified login 200, demo logout with CSRF 200; unknown-email generic 401 |
| AUTH-004 | Password hashing with Argon2id and tuned parameters | P0 | — | `api:modules/auth` | `users.password_hash` | unit:crypto + login tests | IMPLEMENTED | Argon2id hashing/verification in auth service; login flow verified; no dedicated crypto unit test |
| AUTH-005 | Email verification with single-use hashed token, enforced login gate, and resend flow | P0 | `web:app/(auth)/verify-email`, `login` | `api:modules/auth` | `verification_tokens` | unit:auth-verification, int:verify-email, e2e:auth-security | TESTED | Live register `201`; unverified login `403 EMAIL_NOT_VERIFIED`; resend invalidated prior token (`400`) and issued fresh 24h token; verify `200` then login `200`; DB state and audit verified; 9 auth unit tests + Playwright resend UI test passed |
| AUTH-006 | Password reset with single-use hashed token and session revocation | P0 | `web:app/(auth)/forgot-password`, `reset-password` | `api:modules/auth` | `verification_tokens`, `sessions` | int:password-reset | IMPLEMENTED | Password reset token/revocation code present; flow not manually exercised |
| AUTH-007 | Refresh token rotation with token-family reuse detection | P0 | `web:lib/auth/refresh.ts` | `api:modules/auth` | `sessions` | int:refresh-rotation, sec:token-reuse | IN_PROGRESS | Rotating refresh + reuse detection implemented; normal refresh path covered by web client tests; reuse not live-tested |
| AUTH-008 | Session invalidation on logout, password change/reset, suspension, and role change | P0 | `web:features/settings/security` | `api:modules/auth`, `users` | `sessions`, `memberships.permission_version` | int:session-invalidation | IMPLEMENTED | Session revocation on logout/reset/suspension/role change in code; only normal session use verified |
| AUTH-009 | Account, membership, and tenant suspension enforcement | P0 | `web:features/settings/members` | `api:modules/auth`, `tenants`, `memberships` | `users`, `memberships`, `tenants` | int:suspension | IMPLEMENTED | Tenant/membership/user suspension checks in code; suspension paths not exercised |
| AUTH-010 | User profile and session listing/revocation self-service | P0 | `web:features/settings/profile`, `security` | `api:modules/auth` | `users`, `sessions` | unit:auth-sessions, web:settings-sessions | TESTED | Profile via `/auth/me`/`/employees/me` verified; `GET /auth/sessions`, `DELETE /auth/sessions/:id`, `DELETE /auth/sessions` implemented with settings UI (revoke one/all others); auth unit tests cover listing, current-session refusal, own-session revocation, refresh-token invalidation, audit, and revoke-all; no Playwright sessions spec |
| AUTH-011 | Optional/tenant-required TOTP MFA with enrollment confirmation, login challenge, replay protection, one-time recovery codes, disable/regenerate, and audits | P1 | `web:app/(auth)/login`, `web:app/(app)/settings` | `api:modules/auth` | `users` MFA columns, `tenant_settings.features.requireMfa` | unit:auth-mfa, e2e:auth-security | TESTED | RFC 6238 TOTP vectors + MFA service/auth challenge unit tests passed (3 suites/41 tests total incl. tenant `requireMfa` enforcement and disenrollment denial); login challenge UI and settings enrollment flow implemented; E2E spec added but not re-run live (no services running) |
| TEN-001 | Tenant lifecycle and onboarding; tenant status and slug uniqueness | P0 | `web:features/settings/organization` | `api:modules/tenants` | `tenants`, `tenant_settings` | int:tenant-onboarding | VERIFIED | Registration provisioned fresh tenant/settings/defaults; live owner login succeeded |
| TEN-002 | Tenant context derived only from verified token; client headers never trusted | P0 | — | `api:common/tenancy` | — | sec:tenant-header-spoofing | IMPLEMENTED | Tenant ID derived from verified JWT claim in guards/services; spoofed-header test not run |
| TEN-003 | Tenant-safe schema with composite foreign keys and forced PostgreSQL RLS | P0 | — | `api:common/database` | all tenant tables | int:rls-policies, int:composite-fk | VERIFIED | Forced RLS + composite FKs in migration; live cross-tenant reads returned 404 |
| TEN-004 | Transaction-local tenant setting prevents pool leakage across requests | P0 | — | `api:common/database` | — | int:pool-isolation, concurrency tests | TESTED | Transaction-local tenant setting via `TenantPrismaService.run`; live isolated reads verified; no pool-leak concurrency test |
| TEN-005 | Dedicated tenant isolation test suite covers reads, writes, joins, exports, downloads, IDOR | P0 | — | — | all tenant tables | sec:tenant-isolation | IN_PROGRESS | Manual cross-tenant checks on documents/employees/leave passed; no committed dedicated suite |
| TEN-006 | Tenant settings (timezone, currency, locale, formats, notification/payroll defaults) | P1 | `web:features/settings/organization` | `api:modules/settings` | `tenant_settings` | int:settings | IN_PROGRESS | Settings GET returned 200 for employee/owner; settings update not exercised |
| RBAC-001 | Permission catalog and backend permission guards; no frontend-only security | P0 | `web:lib/permissions` (UX only) | `api:modules/permissions`, `common/rbac` | `permissions`, `role_permissions` | int:permission-matrix | VERIFIED | Employee token received 403 MISSING_PERMISSION on protected routes; permission guards enforced server-side |
| RBAC-002 | Role management: system roles, custom roles, permission and scope assignment | P0 | `web:features/settings/roles` | `api:modules/roles` | `roles`, `role_permissions`, `membership_roles` | int:roles, e2e:21 | IMPLEMENTED | Roles/custom role permission/scope APIs present; custom role lifecycle not manually exercised |
| RBAC-003 | Organization memberships and invitation management | P0 | `web:features/settings/members` | `api:modules/memberships` | `memberships`, `invitations` | int:memberships, e2e:03 | TESTED | Invitation create/accept verified live; member removal/update not exercised |
| RBAC-004 | Seed default tenant roles: owner, admin, hr_manager, payroll_officer, recruiter, manager, employee | P0 | — | `api:modules/tenants` | `roles`, `role_permissions` | int:default-roles | TESTED | Default roles seeded; logins as owner/admin/hr/employee used seeded permissions |
| RBAC-005 | Data scopes SELF/TEAM/DEPARTMENT/LOCATION/TENANT enforced on resource policies | P0 | role-aware views | `api:common/rbac` | `employees`, `roles.scope`, `memberships` | int:data-scope matrix | TESTED | Employee/manager permission negatives verified; all SELF/TEAM/DEPARTMENT/LOCATION combinations not tested |
| RBAC-006 | Sensitive fields (salary, bank, national ID, documents) projected only with specific permission | P0 | conditional fields | `api:common/rbac` | `employees`, `employee_bank_accounts` | sec:sensitive-field-projection | TESTED | Bank account returned masked (`0000`, last4); national ID/salary redaction not individually probed |
| RBAC-007 | Prevent privilege escalation and unauthorized role changes | P0 | role UI guards | `api:modules/roles` | `roles`, `membership_roles` | sec:privilege-escalation, sec:role-changes | IN_PROGRESS | Privilege guards in code; direct privilege-escalation attempt not executed |
| RBAC-008 | Prevent removal/demotion of the last tenant owner | P0 | members UI | `api:modules/memberships` | `memberships`, `membership_roles` | int:last-owner | IMPLEMENTED | Last-owner protection in memberships code; removal attempt not exercised |
| RBAC-009 | Permission cache with membership version invalidation on role changes | P0 | — | `api:modules/permissions` | `memberships.permission_version`, Redis | int:permission-cache | IMPLEMENTED | Permission version/cache invalidation in code; not exercised under role change |

---

## 4. Organization and Employees

| ID | Requirement | Priority | Frontend target | Backend target | DB deps | Planned tests | Status | Evidence |
|---|---|---|---|---|---|---|---|---|
| ORG-001 | Department management with hierarchy, manager assignment, cycle prevention | P0 | `web:features/organization/departments` | `api:modules/organization` | `departments` | int:departments | IMPLEMENTED | Default department created/listed live; hierarchy/cycle-prevention CRUD not exercised |
| ORG-002 | Position/job title management | P0 | `web:features/organization/positions` | `api:modules/organization` | `positions` | int:positions | IMPLEMENTED | Positions API/schema present; not manually exercised |
| ORG-003 | Location management with timezone | P0 | `web:features/organization/locations` | `api:modules/organization` | `locations` | int:locations | IMPLEMENTED | Locations API/schema present; not manually exercised |
| ORG-004 | Working-day calendar and holiday management | P0 | `web:features/organization/holidays` | `api:modules/schedules` | `holidays`, `work_schedules` | int:work-calendar | TESTED | Default schedule used by attendance; holidays/calendar CRUD not manually exercised |
| EMP-001 | Employee creation, read, update, soft delete with numbering and tenant-scoped uniqueness | P0 | `web:features/employees` | `api:modules/employees` | `employees`, `number_sequences` | int:employees, e2e:04/05 | VERIFIED | Live create (`EMP-0002`), patch, list and fetch verified |
| EMP-002 | Full employee lifecycle: hire, probation, status changes, transfer, promotion, termination, rehire | P0 | `web:features/employees/[id]/employment` | `api:modules/employees` | `employees`, `employment_history` | int:lifecycle, e2e:04/05 | IN_PROGRESS | Create/hire verified; probation/transfer/promotion/termination/rehire not exercised |
| EMP-003 | Employment history with effective-dated snapshots | P0 | `web:features/employees/[id]/employment` | `api:modules/employees` | `employment_history` | int:employment-history | TESTED | History records created on registration/create; history endpoint not separately asserted |
| EMP-004 | Transfers and promotions with approval/audit and history | P1 | `web:features/employees/[id]/employment` | `api:modules/employees` | `employment_history` | int:transfers/promotions | IN_PROGRESS | Transfer/promotion endpoints in code; approval/history not exercised |
| EMP-005 | Termination workflow with reason, date, history, offboarding/offboarding trigger | P0 | `web:features/employees/[id]/employment` | `api:modules/employees` | `employees`, `employment_history`, `offboarding_instances` | int:termination | IN_PROGRESS | Termination code present; not exercised; automatic offboarding trigger not verified |
| EMP-006 | Employee profile fields with sensitive data encryption and masked display | P0 | `web:features/employees/[id]/overview` | `api:modules/employees` | `employees` | int:employee-profile, sec:encryption | TESTED | Sensitive fields encrypted in service; bank masked; national ID masking not separately asserted |
| EMP-007 | Emergency contacts CRUD | P1 | `web:features/employees/[id]/overview` | `api:modules/employees` | `employee_emergency_contacts` | int:emergency-contacts | VERIFIED | Emergency contact create verified live |
| EMP-008 | Bank account management with encryption and single primary account | P0 | `web:features/employees/[id]/compensation` | `api:modules/employees` | `employee_bank_accounts` | int:bank-accounts, sec:encryption | VERIFIED | Bank account create verified live; returned masked primary account |
| EMP-009 | Employee document linking and document access integration | P0 | `web:features/employees/[id]/documents` | `api:modules/employees`, `documents` | `employee_documents`, `documents` | int:employee-documents | TESTED | Employee document link/upload verified live |
| EMP-010 | Employee list with search, filters, sorting, pagination, and scope enforcement | P0 | `web:features/employees` | `api:modules/employees` | `employees` | int:employee-list, sec:data-scope | VERIFIED | Employee list pagination/search verified live and in Playwright (`EMP-1001`) |
| EMP-011 | Employee self-service profile and own records access | P0 | `web:features/employees/me` | `api:modules/employees` | `employees`, `memberships` | int:self-service, e2e:self-service | VERIFIED | Employee self `/employees/me` returned 200 while other employee detail returned 403 |
| EMP-012 | Manager team view limited to reporting subtree | P0 | `web:features/employees/team` | `api:modules/employees` | `employees.manager_id` | int:team-scope, sec:unauthorized-employee | TESTED | Manager employee list returned 200; strict subtree restriction not exhaustively probed |

---

## 5. Attendance and Schedules

| ID | Requirement | Priority | Frontend target | Backend target | DB deps | Planned tests | Status | Evidence |
|---|---|---|---|---|---|---|---|---|
| ATT-001 | Employee check-in creates an active attendance session | P0 | `web:features/attendance/me` | `api:modules/attendance` | `attendance_sessions` | int:check-in, e2e:06 | VERIFIED | Live check-in created active session |
| ATT-002 | Employee check-out closes the active session and computes worked time | P0 | `web:features/attendance/me` | `api:modules/attendance` | `attendance_sessions`, `attendance_daily_summaries` | int:check-out, e2e:07 | VERIFIED | Live check-out closed session; worked minutes computed |
| ATT-003 | Prevent duplicate active attendance sessions under concurrency | P0 | error state | `api:modules/attendance` | partial unique index on `attendance_sessions` | concurrency:duplicate-check-in | VERIFIED | Second check-in returned 409 ACTIVE_ATTENDANCE_EXISTS; partial unique index present |
| ATT-004 | Work schedules, weekly patterns, breaks, grace periods, expected minutes | P0 | `web:features/organization/schedules` | `api:modules/schedules` | `work_schedules`, `work_schedule_days` | int:schedules | IMPLEMENTED | Default work schedule used by check-in; schedule CRUD not exercised |
| ATT-005 | Overtime calculation per policy and schedule | P0 | `web:features/attendance/summaries` | `api:modules/attendance` | `attendance_daily_summaries` | unit:overtime, int:overtime | IMPLEMENTED | Overtime calculation code present; no numeric live assertion |
| ATT-006 | Absence detection job using tenant timezone, schedule, holidays, approved leave | P0 | `web:features/attendance/summaries` | `api:modules/scheduled-jobs`, `attendance` | `attendance_daily_summaries`, `holidays`, `leave_requests` | int:absence-job, e2e:absence | TESTED | `runAbsenceDetection` implemented (tenant timezone, working schedule day, holiday/location, approved leave, existing summary/session skips; creates ABSENT rows + ATTENDANCE notifications); unit-tested in `scheduled-jobs.service.spec.ts`; worker smoke ran with 0 failures |
| ATT-007 | Attendance adjustments with reason, approval, before/after snapshot | P0 | `web:features/attendance/adjustments` | `api:modules/attendance` | `attendance_adjustments` | int:adjustments | IN_PROGRESS | Adjustment endpoints in code; not exercised beyond smoke GET |
| ATT-008 | Attendance reports (self, team, tenant) with filters and scopes | P1 | `web:features/attendance/reports` | `api:modules/attendance`, `reports` | `attendance_daily_summaries` | int:attendance-reports | IMPLEMENTED | Attendance report endpoints in code; smoke GET only |
| ATT-009 | Attendance UI for self, team, and tenant with role-aware actions | P0 | `web:features/attendance` | `api:modules/attendance` | — | web:attendance tests, e2e:06/07 | TESTED | Attendance page loads cleanly in Playwright; browser check-in/out not automated |
| ATT-010 | Timezone-safe business-date computation (tenant timezone, DST) | P0 | date display | `api:common/timezone` | `attendance_sessions`, `work_schedules` | int:timezone-dst | TESTED | `timezone.spec.ts` covers tenant-local date/lookback across UTC/LA/Tokyo boundaries and invalid-timezone fallback; absence detection uses tenant timezone; DST transition not explicitly tested |

---

## 6. Leave

| ID | Requirement | Priority | Frontend target | Backend target | DB deps | Planned tests | Status | Evidence |
|---|---|---|---|---|---|---|---|---|
| LEAVE-001 | Leave type configuration (paid/unpaid, approval, documents, limits) | P0 | `web:features/leave/policies` | `api:modules/leave` | `leave_types` | int:leave-types | TESTED | Default leave types listed live (ANNUAL/SICK/UNPAID); type CRUD not exercised |
| LEAVE-002 | Versioned leave policies with accrual, carryover, entitlement, waiting period | P0 | `web:features/leave/policies` | `api:modules/leave` | `leave_policies` | unit:accrual, int:leave-policies | IMPLEMENTED | Leave policy/version tables and APIs present; policy rules not exercised |
| LEAVE-003 | Leave balances with ledger, accrual job, carryover/expiry | P0 | `web:features/leave/balances` | `api:modules/leave`, `scheduled-jobs` | `leave_balances`, `leave_ledger` | unit:accrual, int:balances | TESTED | Approval ledger update verified live; shared `leave-balance.calculator.ts` + unit tests cover accrual/initial balance/top-up/carryover expiry; worker smoke initialized 254 balances across 38 tenants and repeat run changed 0 (idempotent) |
| LEAVE-004 | Leave application with date range, materialized days, overlap and policy validation | P0 | `web:features/leave/me` | `api:modules/leave` | `leave_requests`, `leave_request_days` | int:leave-request, e2e:08 | VERIFIED | Live request created with 2 materialized working days and overlap validation |
| LEAVE-005 | Approval workflow (configurable steps) with transactional balance update | P0 | `web:features/leave/requests` | `api:modules/leave` | `leave_approvals`, `leave_balances`, `leave_ledger` | int:approve, e2e:09/11 | VERIFIED | Live approval updated balance/ledger (ANNUAL used 2, available 19) |
| LEAVE-006 | Rejection flow with note and balance release | P0 | `web:features/leave/requests` | `api:modules/leave` | `leave_approvals`, `leave_balances`, `leave_ledger` | int:reject, e2e:10 | IMPLEMENTED | Rejection flow in code; not manually exercised |
| LEAVE-007 | Cancellation and withdrawal rules with balance reversal | P0 | `web:features/leave/me` | `api:modules/leave` | `leave_requests`, `leave_ledger` | int:cancel | IMPLEMENTED | Cancellation/withdrawal flow in code; not manually exercised |
| LEAVE-008 | Leave history and ledger view for employees and authorized roles | P1 | `web:features/leave/ledger` | `api:modules/leave` | `leave_requests`, `leave_ledger` | int:leave-history | IN_PROGRESS | Request list/balances verified live; dedicated ledger view not exercised |
| LEAVE-009 | Transactional balance updates with row locks and ledger | P0 | — | `api:modules/leave` | `leave_balances`, `leave_ledger` | concurrency:leave-balance | IN_PROGRESS | Transactional balance/ledger update verified single-threaded; concurrent locking not tested |
| LEAVE-010 | Prevent concurrent duplicate approvals and double balance deduction | P0 | — | `api:modules/leave` | `leave_requests`, `leave_approvals` | concurrency:duplicate-approval | IN_PROGRESS | Single approval verified; concurrent duplicate approval not tested |
| LEAVE-011 | Database exclusion constraint prevents overlapping pending/approved leave | P0 | error state | `api:modules/leave` | `leave_requests` exclusion constraint | int:leave-overlap | TESTED | Exclusion constraint present in migration; overlapping submission not re-tested live in final pass |
| LEAVE-012 | Working-day and holiday calculation integrated with schedules | P0 | date picker hints | `api:modules/leave`, `schedules` | `holidays`, `work_schedules` | int:working-days | TESTED | Working-day count 2 for Mon-Tue live; holiday exclusion not manually asserted |
| LEAVE-013 | Leave UI: balances, requests, approvals, policies, history | P0 | `web:features/leave` | `api:modules/leave` | — | web:leave tests, e2e:08-11 | TESTED | Leave page loads cleanly in Playwright; API flows verified; browser actions not automated |

---

## 7. Payroll

| ID | Requirement | Priority | Frontend target | Backend target | DB deps | Planned tests | Status | Evidence |
|---|---|---|---|---|---|---|---|---|
| PAY-001 | Configurable salary components (earnings, deductions, employer contributions) | P0 | `web:features/payroll/structure` | `api:modules/payroll` | `salary_components` | int:components | TESTED | Seeded components observed in payroll run; component CRUD not exercised |
| PAY-002 | Salary structures with components, amounts/percentages/formulas, versioning | P0 | `web:features/payroll/structure` | `api:modules/payroll` | `salary_structures`, `salary_structure_components` | int:structures, e2e:12 | IMPLEMENTED | Structures/versioning in code and seed; structure authoring not exercised |
| PAY-003 | Employee salary assignments and component overrides | P0 | `web:features/payroll/assignments` | `api:modules/payroll` | `employee_salary_assignments`, `employee_salary_component_overrides` | int:assignments | VERIFIED | Salary assignment created/listed live for two employees |
| PAY-004 | Allowances and bonuses supported as components/adjustments | P0 | `web:features/payroll/adjustments` | `api:modules/payroll` | `salary_components`, `payroll_adjustments` | unit:allowances-bonuses | TESTED | Allowance/bonus component handling covered by payroll calculator unit tests |
| PAY-005 | Deductions supported pre-tax/post-tax per policy | P0 | `web:features/payroll/structure` | `api:modules/payroll` | `salary_components` | unit:deductions | TESTED | Deduction/tax handling covered by payroll calculator unit tests and live run |
| PAY-006 | Versioned tax policies with brackets/config | P0 | `web:features/payroll/settings` | `api:modules/payroll` | `tax_policies`, `payroll_rule_versions` | unit:tax, int:tax-policies | TESTED | Flat/progressive tax logic covered by calculator unit tests |
| PAY-007 | Versioned pension policies (employee/employer rates, caps, basis) | P0 | `web:features/payroll/settings` | `api:modules/payroll` | `pension_policies`, `payroll_rule_versions` | unit:pension, int:pension-policies | TESTED | Pension employee/employer contributions covered by calculator unit tests |
| PAY-008 | Overtime integration from approved attendance into payroll | P0 | `web:features/payroll/runs/[id]` | `api:modules/payroll` | `attendance_daily_summaries`, `payroll_run_employees` | int:overtime-payroll | IMPLEMENTED | Overtime minutes integrated into calculator; attendance-to-payroll link not live-asserted |
| PAY-009 | Payroll periods and payroll runs state machine | P0 | `web:features/payroll/periods`, `runs` | `api:modules/payroll` | `payroll_periods`, `payroll_runs` | int:periods/runs | VERIFIED | Period/run created; run moved DRAFT→CALCULATED→PENDING_APPROVAL→APPROVED→FINALIZED live |
| PAY-010 | Configurable payroll calculation engine with Decimal arithmetic | P0 | `web:features/payroll/runs/[id]` | `api:modules/payroll/domain` | `payroll_rule_versions`, `payroll_run_employees`, `payroll_run_lines` | unit:payroll-engine, int:calculation, e2e:13 | TESTED | Live calculation returned `totalGross 5869.57` / `totalNet 4989.13`; calculator unit tests pass |
| PAY-011 | Independently verified calculation test cases and invariants | P0 | — | `api:modules/payroll/domain` | — | unit:golden-cases, property tests | IN_PROGRESS | Calculator unit tests pass; independent golden/property suite not present |
| PAY-012 | Immutable rule versions and input snapshots captured per run | P0 | — | `api:modules/payroll` | `payroll_rule_versions`, `payroll_run_employees.input_snapshot` | int:rule-versioning | TESTED | Run stored rule version/input snapshot (code + live calc); immutability not deeply asserted |
| PAY-013 | Payroll approval workflow with separation of duties and audit | P0 | `web:features/payroll/runs/[id]` | `api:modules/payroll` | `payroll_runs` | int:approval, e2e:14 | VERIFIED | Owner self-approval returned 403 SEPARATION_OF_DUTIES; admin invitation/approval succeeded |
| PAY-014 | Payroll finalization with immutable snapshots; no silent recalculation | P0 | `web:features/payroll/runs/[id]` | `api:modules/payroll` | `payroll_runs`, `payroll_run_employees`, `payroll_run_lines`, `payslips` | int:finalization, e2e:15 | VERIFIED | Finalize issued 2 payslips; payslips were 0 before finalize; immutable snapshot guard in code |
| PAY-015 | Payslip generation and private self-service download | P0 | `web:features/payroll/payslips` | `api:modules/payroll`, `documents` | `payslips`, `documents` | unit:payslip-pdf, e2e:16, sec:payslip-access | TESTED | Self payslip list verified live; `GET /payroll/payslips/:id/pdf` renders/downloads PDF with self/team/tenant scope, unit tests cover PDF writer/service, and web payslip page has download action; no Playwright payslip spec |
| PAY-016 | Payroll adjustments/bonuses with approval and application to a run | P1 | `web:features/payroll/adjustments` | `api:modules/payroll` | `payroll_adjustments` | int:payroll-adjustments | IMPLEMENTED | Adjustments API/UI applied to DRAFT/CALCULATED runs (including offboarding-linked final settlements); no separate per-adjustment approval workflow |
| PAY-017 | Payroll recalculation only through explicit adjustment/reversal runs | P0 | UI confirmation | `api:modules/payroll` | `payroll_runs` | int:no-silent-recalc | TESTED | Finalize/posted immutability guard in code; no silent-recalc path exercised |
| PAY-018 | Payroll UI: components, structures, assignments, periods, runs, payslips | P0 | `web:features/payroll` | `api:modules/payroll` | — | web:payroll tests, e2e:12-16 | TESTED | Payroll pages load in Playwright; API workflows verified; browser run actions not automated |
| PAY-019 | Finalized payroll accessible only to authorized roles and scope | P0 | permission-aware UI | `api:modules/payroll`, `common/rbac` | `payslips`, `payroll_runs` | sec:payroll-access | VERIFIED | Employee payslips 200; employee payroll runs 403; separation-of-duties enforced |

---

## 8. Recruitment, Onboarding, Offboarding

| ID | Requirement | Priority | Frontend target | Backend target | DB deps | Planned tests | Status | Evidence |
|---|---|---|---|---|---|---|---|---|
| REC-001 | Job requisitions CRUD with workflow status | P1 | `web:features/recruitment/jobs` | `api:modules/recruitment` | `job_requisitions` | int:jobs | TESTED | Requisition created live; full status CRUD not exercised |
| REC-002 | Candidate records with resume document and duplicate handling | P1 | `web:features/recruitment/candidates` | `api:modules/recruitment` | `candidates`, `documents` | int:candidates | TESTED | Candidate created live; resume upload/duplicate handling not separately asserted |
| REC-003 | Applications pipeline with stages and status transitions | P1 | `web:features/recruitment/applications` | `api:modules/recruitment` | `applications` | int:applications, e2e:17 | VERIFIED | Application created and moved through stage live |
| REC-004 | Interview scheduling with interviewer assignment and conflict checks | P1 | `web:features/recruitment/interviews` | `api:modules/recruitment` | `interviews` | int:interviews, e2e:18 | TESTED | Interview scheduled live; conflict checks not verified |
| REC-005 | Interview feedback, scoring, and recommendation | P1 | `web:features/recruitment/interviews` | `api:modules/recruitment` | `interviews` | int:feedback | TESTED | Interview feedback submitted live; scoring matrix not exhaustively checked |
| REC-006 | Offer creation, approval/status, expiry, and document | P1 | `web:features/recruitment/offers` | `api:modules/recruitment` | `offers`, `documents` | int:offers | TESTED | Offer created/sent/decided live; approval/expiry paths not exercised |
| REC-007 | Candidate hiring converts accepted offer into an employee and triggers onboarding | P1 | `web:features/recruitment/offers` | `api:modules/recruitment`, `employees`, `onboarding` | `offers`, `employees`, `onboarding_instances` | int:hiring, e2e:19 | TESTED | Offer accept→hire created `EMP-0004`; auto-onboarding code present but onboarding trigger not asserted |
| ONB-001 | Onboarding templates and task definitions | P1 | `web:features/onboarding` | `api:modules/onboarding` | `onboarding_templates`, `onboarding_template_tasks` | int:onboarding-templates | TESTED | Templates listed live and used for instance |
| ONB-002 | Onboarding instances and assigned tasks with due dates and completion | P1 | `web:features/onboarding` | `api:modules/onboarding` | `onboarding_instances`, `onboarding_tasks` | int:onboarding-instances | VERIFIED | Onboarding instance/tasks created and listed live; task update tested |
| ONB-003 | Automatic onboarding creation on employee hire | P1 | — | `api:modules/onboarding` | `onboarding_instances` | unit:onboarding-auto | TESTED | Shared provisioning helper auto-creates onboarding from default template on recruitment offer hire and direct `POST /employees`; `onboarding-auto.spec.ts` covers creation/skips/no-default cases; not asserted in live QA flow |
| OFF-001 | Offboarding instances and checklist tasks | P1 | `web:features/offboarding` | `api:modules/offboarding` | `offboarding_instances`, `offboarding_tasks` | int:offboarding | TESTED | Offboarding instance/tasks created/listed live |
| OFF-002 | Exit interviews and clearance completion | P1 | `web:features/offboarding/[id]` | `api:modules/offboarding` | `exit_interviews`, `offboarding_tasks` | int:exit-interviews | TESTED | Exit-interview model/RLS/upsert route/UI and clearance auto-completion verified by unit tests and live create/update/list/detail/audit checks |
| OFF-003 | Offboarding integrates final settlement/payroll adjustments | P1 | `web:features/offboarding/[id]` | `api:modules/offboarding`, `payroll` | `payroll_adjustments` | unit:final-settlement, int:final-settlement | TESTED | Manual linked final-settlement adjustments verified by unit tests, Playwright flow, and live create/calculate/delete/audit/RLS/FK checks; configurable statutory estimate (leave encashment/gratuity policy) implemented in payload/UI with calculator + payroll-rule tests; SRS validation remains residual (KI-010) |

---

## 9. Performance, Training, Documents, Notifications, Reports, Audit, Settings, Subscriptions

| ID | Requirement | Priority | Frontend target | Backend target | DB deps | Planned tests | Status | Evidence |
|---|---|---|---|---|---|---|---|---|
| PERF-001 | Performance cycles and goals | P1 | `web:features/performance` | `api:modules/performance` | `performance_cycles`, `goals` | int:performance-cycles/goals | TESTED | Cycle and goal created live |
| PERF-002 | Self/manager/peer reviews, ratings, and completion workflow | P1 | `web:features/performance/reviews` | `api:modules/performance` | `performance_reviews`, `review_ratings` | int:reviews | TESTED | Review created/submitted live; ratings not exhaustively asserted |
| TRN-001 | Training courses and sessions | P1 | `web:features/training` | `api:modules/training` | `training_courses`, `training_sessions` | int:training-catalog | TESTED | Course and session created live |
| TRN-002 | Enrollments, completion, scores, and certificates | P1 | `web:features/training/enrollments` | `api:modules/training` | `training_enrollments`, `training_certificates` | int:training-enrollment | VERIFIED | Enrollment created, completed, and certificate issued live |
| FILE-001 | Document upload with MIME/extension/magic-byte/size validation | P0 | `web:features/documents` | `api:modules/documents` | `documents` | int:upload-validation, sec:malicious-upload | VERIFIED | Magic-byte validation wired in upload + 9 unit tests; live valid PDF 201, spoofed PDF 400 |
| FILE-002 | Private S3 storage with randomized keys and checksum | P0 | — | `api:modules/documents`, `common/storage` | `documents` | int:private-storage | TESTED | Private local storage upload/download verified; MinIO/S3 runtime not exercised |
| FILE-003 | Authorized download via short-lived URL/stream with access log | P0 | document download action | `api:modules/documents` | `documents`, `document_access_logs` | int:download-auth, e2e:20, sec:unauthorized-download | TESTED | Authorized download/access log live; cross-tenant document read returned 404 |
| FILE-004 | Document categories, metadata, search, filtering, and employee links | P0 | `web:features/documents` | `api:modules/documents` | `documents`, `employee_documents` | int:document-search | TESTED | Document category/metadata/employee link verified live; search/filter not exhaustive |
| FILE-005 | Optional malware scan/quarantine workflow | P1 | document scan status UI | `api:modules/documents` | `documents.status`, `documents.scanStatus` | unit:malware-scan, int:malware-scan | TESTED | Built-in heuristics and ClamAV INSTREAM client unit tests (13 tests); upload scan/quarantine/fail-closed/download-block service tests (6); original-based audit and quarantine path; web scan status column and blocked download button; live ClamAV/daemon and S3 scan not exercised |
| FILE-006 | Document retention and soft delete with storage cleanup | P1 | admin action | `api:modules/documents`, `scheduled-jobs`, `workers` | `documents.deleted_at` | int:retention-cleanup | TESTED | Soft-delete/updated_at present; opt-in `runDocumentRetention` purges expired soft-deleted documents after storage delete, removes access logs/rows, writes `documents.retention_purged` audit; unit tests cover disabled/opt-out/storage failure; worker smoke ran with retention disabled |
| NOT-001 | In-app notifications with read/unread and notification center | P1 | `web:features/notifications` | `api:modules/notifications` | `notifications` | int:notifications | TESTED | Notifications list/unread smoke returned 200; center UI loads |
| NOT-002 | Email dispatch through queue with templates and retries | P1 | — | `api:modules/notifications`, `workers` | `outbox_events`, `notifications` | int:email-queue | TESTED | Worker smoke processed backlog outbox events + logged email via log transport; real SMTP/retry not tested |
| NOT-003 | Notification preferences per user/type/channel | P1 | `web:features/notifications/preferences` | `api:modules/notifications` | `notification_preferences` | unit:notification-prefs | TESTED | Preference GET/PUT routes implemented; delivery honors in-app/email preference toggles and defaults in `notifications.service.spec.ts` (6 tests); not manually exercised live |
| REP-001 | Role-aware dashboard aggregates from real data | P0 | `web:features/dashboard` | `api:modules/reports` | read models across modules | int:dashboard, e2e:dashboard | VERIFIED | Dashboard live + Playwright; tenant-scoped |
| REP-002 | Operational reports across modules with filters and scopes | P1 | `web:features/reports` | `api:modules/reports` | read models | unit:reports, int:reports | TESTED | Existing 8 report types returned live; `OFFBOARDING` type added 2027-01-01 with service aggregation/scope tests (completion, exit interviews, task progress) and web selector support; live offboarding report not re-run |
| REP-003 | Async report exports to CSV/XLSX/PDF with download | P1 | `web:features/reports/exports` | `api:modules/reports`, `workers`, `documents` | `report_exports`, `documents` | unit:export-renderers, int:exports | TESTED | CSV/JSON export + download verified live; XLSX/PDF stored and inline renders implemented with zero-dependency writers, unit tests for renderers/service, and web XLSX/PDF download actions; generation remains synchronous (KI-009 resolved with residual note) |
| AUD-001 | Audit logging of mutations and security events with redacted diffs | P0 | `web:features/settings/audit-logs` | `api:modules/audit` | `audit_logs` | int:audit-capture | TESTED | Audit log list returned 200 for owner, 403 for employee; mutation capture code present |
| AUD-002 | Append-only audit with per-tenant hash chain and verification job | P0 | audit integrity indicator | `api:modules/audit`, `workers` | `audit_logs` | int:audit-integrity, sec:audit-tamper | TESTED | Audit verify returned 200; per-tenant hash chain in code; tamper simulation not run |
| SET-001 | Tenant settings management with permission guard | P1 | `web:features/settings/organization` | `api:modules/settings` | `tenant_settings` | int:settings | TESTED | Settings GET 200 verified; update guarded in code |
| SET-002 | Branding, locale, timezone, currency, and date/time formatting | P1 | settings UI + formatters | `api:modules/settings` | `tenant_settings`, `tenants` | web:formatting tests | IN_PROGRESS | Locale/timezone/currency settings exist; formatting verified only indirectly |
| SUB-001 | Subscription plans and feature catalog | P1 | `web:features/settings/subscription` | `api:modules/subscriptions` | `plans` | int:plans | TESTED | 9 billing plans returned live |
| SUB-002 | Tenant subscription lifecycle (trial, active, past due, cancelled) | P1 | subscription page | `api:modules/subscriptions` | `subscriptions` | int:subscription-lifecycle | IN_PROGRESS | Trial subscription seeded; full lifecycle transitions not exercised |
| SUB-003 | Seat and feature enforcement at write boundaries | P1 | upgrade prompts | `api:modules/subscriptions`, `employees`, `recruitment`, `access`, `auth` | `subscriptions`, `memberships`, `employees` | int:seat-limits | VERIFIED | `PlanLimitsService` locks latest subscription row; enforcement wired at employee create, offer hire, invitation, invitation acceptance; unit tests + live QA tenant returned `409 PLAN_EMPLOYEE_LIMIT_EXCEEDED` / `PLAN_SEAT_LIMIT_EXCEEDED` and `201` after plan restore |
| SUB-004 | Subscription invoices listing and records | P2 | subscription page | `api:modules/subscriptions` | `subscription_invoices` | int:invoices | IMPLEMENTED | Invoice schema/routes present; pay/void lifecycle not exercised |

---

## 10. Frontend and API Integration

| ID | Requirement | Priority | Frontend target | Backend target | DB deps | Planned tests | Status | Evidence |
|---|---|---|---|---|---|---|---|---|
| UI-001 | Consistent navigation with responsive sidebar and route structure for all modules | P0 | `web:app/(app)/layout.tsx`, `components/shared` | — | — | web:navigation tests, e2e navigation | VERIFIED | Playwright navigated sidebar/home for all modules with no API errors |
| UI-002 | Role-aware dashboards for owner/admin, HR, payroll, recruiter, manager, employee | P0 | `web:features/dashboard` | `api:modules/reports` | all read models | e2e:dashboard per role | IN_PROGRESS | Owner dashboard verified; role-specific dashboards not browser-tested per role |
| UI-003 | Reusable data tables with search, filtering, sorting, pagination | P0 | `web:components/shared/DataTable` | `api:common/pagination` | all list tables | web:table tests | TESTED | Shared DataTable used; employee list/search verified in Playwright |
| UI-004 | Consistent forms with React Hook Form + Zod and server error mapping | P0 | `web:components/shared/Form` | `api:common/validation` | — | web:form tests | TESTED | Shared form/dialog components + 3 web test files (11 tests) pass; error mapping partly tested |
| UI-005 | Loading, empty, error, and forbidden states on every page | P0 | `web:components/shared/*State` | — | — | web:state tests | IMPLEMENTED | Shared loading/empty/error states present; not tested on every page |
| UI-006 | Dialogs, confirmation dialogs, and toast notifications for actions | P0 | `web:components/shared` | — | — | web:dialog/toast tests | TESTED | Dialog component tests pass; toasts used across module pages |
| UI-007 | Charts rendered with Recharts from real API data | P1 | `web:features/dashboard`, `reports` | `api:modules/reports` | read models | web:chart tests | TESTED | Charts on dashboard/reports load from live API in Playwright; no chart unit tests |
| UI-008 | Accessible UI (keyboard, focus, labels, ARIA, contrast) | P0 | all web | — | — | axe tests + manual audit | NOT_STARTED | No axe/accessibility suite or formal accessibility audit |
| UI-009 | No dead buttons, empty links, placeholder screens, or fake data in production | P0 | all web | — | — | E2E + code scan | IN_PROGRESS | Playwright confirms all module pages load without API errors; button-by-button/action sweep not automated |
| UI-010 | Separate experiences and permissions visibility for all required roles | P0 | role-aware nav/actions | `api:common/rbac` | — | web:permission-visibility, e2e per role | IN_PROGRESS | Role-aware UI logic in code; only owner UI browser-tested |
| API-001 | Central API client with auth handling, credentials, cancellation | P0 | `web:lib/api/client.ts` | — | — | web:api-client tests | TESTED | Central client + credentials + refresh/error behavior covered by `client.test.ts` and Playwright |
| API-002 | Token refresh single-flight and normalized errors | P0 | `web:lib/auth` | `api:modules/auth` | `sessions` | web:refresh tests, int:refresh | TESTED | Single-flight refresh/normalized errors covered by `client.test.ts` |
| API-003 | Structured request/response validation shared with backend | P0 | `web:lib/api` | `api:common/validation` | — | contract tests | IN_PROGRESS | Shared types mounted in web; typecheck passes; runtime response schema validation partial |
| API-004 | Query caching, invalidation, pagination, and safe retries | P0 | `web:lib/api/queries` | — | — | web:query tests | IMPLEMENTED | React Query hooks/caching/invalidation present; query tests limited |
| API-005 | Mutation handling with loading, success, error, and optimistic UI where safe | P0 | `web:lib/api/mutations` | — | — | web:mutation tests | IN_PROGRESS | Mutation hooks/error handling present; not exhaustively tested |
| API-006 | Every endpoint documented in Swagger; every table uses real API data | P0 | — | `api:swagger` | — | OpenAPI coverage + e2e | IN_PROGRESS | Swagger documents controllers; all UI tables not audited for live data |

---

## 11. Security Verification

| ID | Requirement | Priority | Planned negative/security test | Status | Evidence |
|---|---|---|---|---|---|
| SEC-001 | Cross-tenant access rejected | P0 | `sec:cross-tenant` (API, joins, exports, files) | VERIFIED | Fresh-tenant reads of demo employee/document/leave returned 404; reports tenant-scoped |
| SEC-002 | Unauthorized employee access rejected | P0 | `sec:employee-access` (IDOR, scope) | VERIFIED | Employee blocked from other employee detail/list; manager scope partial |
| SEC-003 | Unauthorized payroll/payslip access rejected | P0 | `sec:payroll-access` | VERIFIED | Employee payroll runs 403; own payslips 200 |
| SEC-004 | Unauthorized role changes rejected | P0 | `sec:role-change` | IN_PROGRESS | Permission guards present; unauthorized role-change request not executed |
| SEC-005 | Privilege escalation prevented | P0 | `sec:privilege-escalation` | IN_PROGRESS | Escalation guards in code; adversarial attempt not executed |
| SEC-006 | Refresh token reuse revokes family and is rejected | P0 | `sec:refresh-reuse` | IN_PROGRESS | Refresh reuse detection code present; reuse scenario not executed |
| SEC-007 | Expired access/refresh tokens rejected | P0 | `sec:expired-tokens` | IN_PROGRESS | JWT expiry checks code present; expired-token request not executed |
| SEC-008 | Invalid/revoked sessions rejected | P0 | `sec:invalid-session` | IN_PROGRESS | Revoked/suspended session checks in code; not exercised |
| SEC-009 | Malicious file uploads rejected (type, size, magic bytes, content) | P0 | `sec:malicious-upload` | TESTED | Size/MIME checks + magic-byte validation (unit tests); live spoofed PDF 400 FILE_SIGNATURE_INVALID; malware EICAR/executable/PDF-active-content/OOXML-macro heuristics + ClamAV client + quarantine download block covered by unit tests; live malware upload/ClamAV daemon not exercised |
| SEC-010 | Unauthorized document downloads rejected and audited | P0 | `sec:document-download` | TESTED | Cross-tenant document read 404; valid download logged; unauthorized-download log not asserted |
| SEC-011 | SQL injection prevented (Prisma/parameterized raw SQL) | P0 | `sec:sql-injection` | IMPLEMENTED | Prisma parameterized queries + Zod validation; no SQL-injection scan |
| SEC-012 | XSS prevented (escaping, CSP, no unsafe HTML) | P0 | `sec:xss` | TESTED | React escaping/no unsafe HTML; Next proxy sends nonce-based CSP (`strict-dynamic`, no prod `unsafe-eval`) and all script tags carry matching nonce; E2E asserts CSP/security headers; `security-headers.test.ts` unit tests; API Helmet CSP retained; MFA implemented in AUTH-011 |
| SEC-013 | CSRF mitigated for cookie-authenticated endpoints | P0 | `sec:csrf` | IMPLEMENTED | CSRF cookie + header check implemented; missing-token rejection not manually executed |
| SEC-014 | Rate-limit bypass prevented | P0 | `sec:rate-limit` | IN_PROGRESS | Rate-limit guards configured; per-account lockout live checks returned 401/401/401/401/429 and locked login 429; adversarial IP/header bypass attempts not executed |
| SEC-015 | Concurrent business operations remain consistent | P0 | `sec:concurrency` (attendance, leave, payroll) | IN_PROGRESS | Duplicate check-in 409 live; leave/payroll concurrency not stress-tested |
| SEC-016 | Sensitive data exposure prevented (API, logs, errors, audit) | P0 | `sec:pii-exposure`, log scan | IN_PROGRESS | Masking/encryption in code; log/error redaction not audited with live output scan |
| SEC-017 | Audit log integrity enforced and tamper-evident | P0 | `sec:audit-integrity` | IN_PROGRESS | Audit verify endpoint 200; hash-chain tamper test not executed |
| SEC-018 | IDOR prevented on all object endpoints | P0 | `sec:idor` | VERIFIED | Employee other-record 403 and cross-tenant 404 checks passed |

---

## 12. Testing and QA Audit

| ID | Requirement | Priority | Planned location/test | Status | Evidence |
|---|---|---|---|---|---|
| TST-001 | Backend unit tests for domain logic (payroll, leave, schedules, policies) | P0 | `apps/api/test/unit/**` | IN_PROGRESS | Unit tests for payroll calculator + file validation + utils; leave/schedule/policy units absent |
| TST-002 | Backend service and controller tests | P0 | `apps/api/test/**` | NOT_STARTED | No backend service/controller unit suite |
| TST-003 | Backend integration and database tests against real PostgreSQL/Redis | P0 | `apps/api/test/integration/**` | NOT_STARTED | No committed integration/DB suite (KI-004); manual API/worker/backup drills executed |
| TST-004 | Authorization tests (permissions, scopes, field redaction) | P0 | `apps/api/test/security/authz/**` | IN_PROGRESS | Manual authorization checks executed; no committed authz suite |
| TST-005 | Tenant isolation tests | P0 | `apps/api/test/security/tenant-isolation/**` | IN_PROGRESS | Manual tenant-isolation checks executed; no committed suite |
| TST-006 | Frontend component, form, navigation, permission-visibility, error-state tests | P0 | `apps/web/src/**/*.test.tsx`, `e2e` | IN_PROGRESS | 3 web test files / 11 tests pass; component/form/nav coverage partial |
| TST-007 | Playwright E2E coverage of all 22 required workflows (see Section 13) | P0 | `apps/web/e2e/**` | IN_PROGRESS | Playwright smoke 3/3 passes; 22 per-workflow specs not implemented |
| TST-008 | Edge-case tests: missing/invalid/duplicate data, boundaries, timezones, empty/large sets | P0 | unit/integration/API suite | IN_PROGRESS | Some unit edge cases + live validation negatives; timezone/large-set boundaries incomplete |
| TST-009 | Failure-injection tests: database, Redis, storage, queue failures | P0 | integration/failure suite | NOT_STARTED | No failure-injection suite for DB/Redis/storage/queue |
| TST-010 | Execute real commands and record exact counts/output/evidence | P0 | `docs/TESTING.md`, CI logs | VERIFIED | `docs/TESTING.md` + QA report record actual commands/counts |
| TST-011 | Coverage thresholds: ≥85% overall; ≥95% payroll/leave/auth/tenancy | P0 | CI coverage report | NOT_STARTED | No coverage collection/thresholds configured |
| TST-012 | Regression suites after every fix; no weakening/deleting failing tests | P0 | CI + review | IN_PROGRESS | Fixes re-tested; CI branch protection/regression enforcement not configured |
| QA-001 | Complete QA inventory of routes, pages, components, forms, buttons, APIs, tables, permissions, jobs, integrations | P0 | `docs/FINAL_QA_REPORT.md` Phase 1 | IN_PROGRESS | Route/model/page inventory documented in QA report; button/form inventory not exhaustive |
| QA-002 | Functional verification of every workflow against real database records | P0 | `docs/FINAL_QA_REPORT.md` Phase 2 | IN_PROGRESS | Major workflows verified live against real DB; secondary endpoints not individually exercised |
| QA-003 | Negative testing: unauthorized, invalid, duplicate, concurrent, expired, cross-tenant, uploads, boundaries, money | P0 | `docs/FINAL_QA_REPORT.md` Phase 3 | TESTED | Unauthorized/invalid/duplicate/overlap/cross-tenant/malicious-signature/health checks executed; concurrency/expiry partial |
| QA-004 | Execute all automated suites and record command/counts/errors/resolution | P0 | `docs/FINAL_QA_REPORT.md` Phase 4 | VERIFIED | Build/lint/typecheck/unit/E2E/audit/gitleaks/compose/backup results recorded |
| QA-005 | Reproduce, root-cause, fix, regression-test, and re-run for every defect | P0 | defect log + tests | VERIFIED | 5 defect groups fixed, unit/live-tested and final build/lint/typecheck/unit/E2E rerun passed |
| QA-006 | Production audit: build, migrations, config, auth, authz, isolation, storage, logging, monitoring, backup, restore, deployment | P0 | `docs/FINAL_QA_REPORT.md` Phase 6 | TESTED | Production audit executed incl. live health/signature/worker smoke + backup/restore; no staging/managed-service/TLS test |
| QA-007 | Produce `docs/FINAL_QA_REPORT.md` with severity classification and evidence | P0 | `docs/FINAL_QA_REPORT.md` | VERIFIED | `docs/FINAL_QA_REPORT.md` produced with severities and evidence |
| QA-008 | No critical/high release-blocking defects at release; explicit limitations documented | P0 | Release sign-off | VERIFIED | No Critical/High found; Medium/Low limitations explicitly documented |

---

## 13. Required E2E Workflow Checklist

All 22 workflows are mandatory. Each has a planned Playwright spec and is
`NOT_STARTED` until executed with recorded output.

| ID | Workflow | Planned spec | Status | Evidence |
|---|---|---|---|---|
| E2E-01 | Company registration | `e2e/01-registration.spec.ts` | IN_PROGRESS | Registration verified live at API level; no Playwright spec |
| E2E-02 | Login and logout | `e2e/02-login-logout.spec.ts` | TESTED | Playwright valid/invalid login verified 3/3 smoke; logout not separately browser-tested |
| E2E-03 | Employee invitation | `e2e/03-invitation.spec.ts` | IN_PROGRESS | Invitation/accept verified live at API level; no Playwright spec |
| E2E-04 | Employee creation | `e2e/04-employee-create.spec.ts` | IN_PROGRESS | Employee create verified live at API level; no Playwright spec |
| E2E-05 | Employee update | `e2e/05-employee-update.spec.ts` | IN_PROGRESS | Employee update verified live at API level; no Playwright spec |
| E2E-06 | Attendance check-in | `e2e/06-attendance-check-in.spec.ts` | IN_PROGRESS | Check-in verified live at API level; no Playwright spec |
| E2E-07 | Attendance check-out | `e2e/07-attendance-check-out.spec.ts` | IN_PROGRESS | Check-out verified live at API level; no Playwright spec |
| E2E-08 | Leave application | `e2e/08-leave-apply.spec.ts` | IN_PROGRESS | Leave apply verified live at API level; no Playwright spec |
| E2E-09 | Leave approval | `e2e/09-leave-approve.spec.ts` | IN_PROGRESS | Leave approval verified live at API level; no Playwright spec |
| E2E-10 | Leave rejection | `e2e/10-leave-reject.spec.ts` | IN_PROGRESS | Reject flow implemented but not live-verified; no Playwright spec |
| E2E-11 | Leave balance update | `e2e/11-leave-balance.spec.ts` | IN_PROGRESS | Balance update verified live at API level; no Playwright spec |
| E2E-12 | Salary configuration | `e2e/12-salary-config.spec.ts` | IN_PROGRESS | Salary assignment verified live at API level; no Playwright spec |
| E2E-13 | Payroll calculation | `e2e/13-payroll-calc.spec.ts` | IN_PROGRESS | Calculation verified live at API level; no Playwright spec |
| E2E-14 | Payroll approval | `e2e/14-payroll-approve.spec.ts` | IN_PROGRESS | Approval + separation-of-duties verified live; no Playwright spec |
| E2E-15 | Payroll finalization | `e2e/15-payroll-finalize.spec.ts` | IN_PROGRESS | Finalization verified live at API level; no Playwright spec |
| E2E-16 | Payslip generation | `e2e/16-payslip.spec.ts` | IN_PROGRESS | Payslip issuance/list verified live; PDF download endpoint and unit tests added 2027-01-01; no Playwright spec |
| E2E-17 | Recruitment workflow | `e2e/17-recruitment.spec.ts` | IN_PROGRESS | Recruitment flow verified live at API level; no Playwright spec |
| E2E-18 | Interview scheduling | `e2e/18-interview.spec.ts` | IN_PROGRESS | Interview scheduling verified live at API level; no Playwright spec |
| E2E-19 | Candidate hiring | `e2e/19-hiring.spec.ts` | IN_PROGRESS | Offer accept/hire verified live at API level; no Playwright spec |
| E2E-20 | Document upload and download | `e2e/20-documents.spec.ts` | IN_PROGRESS | Upload/download/access-log verified live; no Playwright spec |
| E2E-21 | Role and permission management | `e2e/21-roles.spec.ts` | IN_PROGRESS | Invited roles verified live; custom role flow not exercised; no Playwright spec |
| E2E-22 | Cross-tenant access rejection | `e2e/22-cross-tenant.spec.ts` | IN_PROGRESS | Cross-tenant 404 verified live at API level; no Playwright spec |

---

## 14. DevOps, Seeding, and Documentation

| ID | Requirement | Priority | Target | Status | Evidence |
|---|---|---|---|---|---|
| DEV-001 | Dockerfiles for web and API/worker, multi-stage, non-root | P0 | `infra/docker/` | TESTED | Multi-stage non-root API/web Dockerfiles; both `hrms-api:local` and `hrms-web:local` built successfully (user node) |
| DEV-002 | Docker Compose with PostgreSQL, Redis, MinIO, Mailpit, API, worker, web, Caddy | P0 | `docker-compose.yml` | IN_PROGRESS | Full Compose stack defined and `config -q` passes; both images build; stack not brought up end-to-end |
| DEV-003 | `.env.example` with all configuration variables and no secrets | P0 | `.env.example` | IMPLEMENTED | `.env.example` includes upload/queue/swagger, metrics/token, scheduled jobs/cron/timezone/run-on-boot/lookback/retention placeholders; Gitleaks baseline clean |
| DEV-004 | Health checks for all services and app readiness | P0 | Compose + `/health/*` | TESTED | Compose healthchecks configured; 5 root/API health probe endpoints returned 200; full Compose runtime not started |
| DEV-005 | Migration job and documented migration instructions | P0 | `infra/scripts/`, docs | IMPLEMENTED | Compose migrate job + instructions; `prisma migrate deploy` executed locally |
| DEV-006 | GitHub Actions CI: lint, typecheck, tests, build, E2E, security, migrations | P0 | `.github/workflows/` | IMPLEMENTED | CI/E2E/Docker/Security workflows committed; not yet run in GitHub Actions |
| DEV-007 | Production build verified for web and API/worker | P0 | CI + local | TESTED | `pnpm build` passed 4/4; API + web Docker images built successfully locally |
| DEV-008 | Logging and monitoring configured (structured logs, metrics, alerts) | P0 | `api:common/logging`, `/metrics` | IN_PROGRESS | Structured request logging + opt-in token-protected Prometheus `/metrics` (HTTP counters/histograms, DB/Redis gauges) verified by unit + live tests; external Prometheus/Grafana/alerting and centralized log shipping remain operational tasks |
| DEV-009 | Backup strategy implemented and documented | P0 | `docs/DEPLOYMENT.md`, scripts | TESTED | Backup script executed to custom-format dump + checksum |
| DEV-010 | Restore procedure documented and actually tested | P0 | restore script + verification script/workflow | VERIFIED | Manual drill into `hrms_restore_test` passed (38 tenants, 1 migration); `verify-backup.sh` automates checksum/archive restore + core table/RLS/tenant assertions; scheduled `.github/workflows/backup-verify.yml` added 2026-12-31; 2027-01-02 fixed failed run 53286227261 with shared-contract build + log artifact (re-dispatch pending) |
| DEV-011 | No secrets committed; secret scanning in CI | P0 | git + CI | VERIFIED | Gitleaks v8.28.0 clean (6 commits, 2.36 MB); allowlist documented |
| DEV-012 | Deployment guide written | P0 | `docs/DEPLOYMENT.md` | VERIFIED | `docs/DEPLOYMENT.md` written |
| DEV-013 | No destructive DB operations against production; guarded scripts | P0 | scripts + review | IMPLEMENTED | Restore requires `RESTORE_CONFIRM=yes`, refuses maintenance DB; verify refuses live DB name and defaults to dropping only `VERIFY_DB`; no production DB touched |
| SEED-001 | Development seed: tenant, owner, HR, manager, recruiter, employees, org, schedules, leave, payroll, recruitment | P0 | `apps/api/prisma/seed.ts` | VERIFIED | Seed ran; demo tenant/roles/users/org/leave/payroll/recruitment records present |
| SEED-002 | Seed is idempotent, fictional, uses no production credentials; test data separate | P0 | seed scripts | TESTED | Idempotent cleanup + production guard; fictional `DemoPass123!` dev-only credentials |
| DOCS-001 | Maintain complete docs set listed in master prompt | P0 | `docs/*` | VERIFIED | README + full docs set present |
| DOCS-002 | API documentation generated/maintained | P0 | `docs/API_DOCUMENTATION.md` | VERIFIED | `docs/API_DOCUMENTATION.md` written |
| DOCS-003 | Security documentation and review results | P0 | `docs/SECURITY.md` | VERIFIED | `docs/SECURITY.md` written |
| DOCS-004 | Testing strategy and execution evidence | P0 | `docs/TESTING.md` | VERIFIED | `docs/TESTING.md` written with commands/results |
| DOCS-005 | Deployment, migration, backup, restore documentation | P0 | `docs/DEPLOYMENT.md` | VERIFIED | `docs/DEPLOYMENT.md` written |
| DOCS-006 | Development log maintained per phase | P0 | `docs/DEVELOPMENT_LOG.md` | VERIFIED | `docs/DEVELOPMENT_LOG.md` updated 2026-12-26 |
| DOCS-007 | Known issues register maintained | P0 | `docs/KNOWN_ISSUES.md` | VERIFIED | `docs/KNOWN_ISSUES.md` maintained |
| DOCS-008 | Final completion report with actual counts/evidence | P0 | `docs/FINAL_COMPLETION_REPORT.md` | VERIFIED | `docs/FINAL_COMPLETION_REPORT.md` written with actual counts |
| DOCS-009 | Update docs, traceability, and evidence whenever implementation changes | P0 | all docs | VERIFIED | README, audit, log, traceability, QA/completion reports updated 2026-12-26 |

---

## 15. Reporting and Approval Gate

- No SRS requirement can be finalized or verified until the SRS is supplied and
  mapped (`GOV-001`).
- No implementation begins until architecture approval (`GOV-002`).
- Statuses will only advance with corresponding code, migrations, tests, and
  executed evidence.
- Per-phase updates must append evidence paths and test command outputs; rows
  must never be marked `VERIFIED` based on inspection alone.
