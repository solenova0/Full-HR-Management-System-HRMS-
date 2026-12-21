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
| Design documents created | Audit, master prompt, QA prompt, SRS placeholder, architecture, database design, traceability, implementation plan |
| Application implementation | None — all functional requirements `NOT_STARTED` |
| Tests executed | None |
| Evidence recorded | Design documents only |

---

## 1. Governance and Delivery

| ID | Requirement | Priority | Frontend target | Backend target | DB deps | Planned tests | Status | Evidence |
|---|---|---|---|---|---|---|---|---|
| GOV-001 | Import the complete SRS and map every SRS requirement ID, priority, and acceptance criterion into this matrix | P0 | — | — | — | Traceability review | BLOCKED | SRS not supplied; `docs/SRS.md` placeholder |
| GOV-002 | Obtain explicit architecture approval before implementation | P0 | — | — | — | Owner sign-off | IN_PROGRESS | `docs/ARCHITECTURE.md` v0.1 awaiting approval |
| GOV-003 | Maintain this traceability matrix continuously through all phases | P0 | — | — | — | Phase gate review | IN_PROGRESS | This baseline; update per phase |
| GOV-004 | Maintain repository audit with existing/missing functionality, debt, security, integrations, order | P0 | — | — | — | Review | IMPLEMENTED | `docs/PROJECT_AUDIT.md` |
| GOV-005 | Maintain architecture document | P0 | — | — | — | Review | IMPLEMENTED | `docs/ARCHITECTURE.md` |
| GOV-006 | Maintain database design document | P0 | — | — | — | Review | IMPLEMENTED | `docs/DATABASE_DESIGN.md` |
| GOV-007 | Maintain prioritized implementation plan | P0 | — | — | — | Review | IMPLEMENTED | `docs/IMPLEMENTATION_PLAN.md` |
| GOV-008 | Preserve master prompt and final QA audit brief as project references | P0 | — | — | — | Review | IMPLEMENTED | `docs/MASTER_PROMPT.md`, `docs/QA_AUDIT_PROMPT.md` |
| GOV-009 | Produce and maintain API, security, testing, deployment, development log, known issues docs | P0 | — | — | — | Docs review | NOT_STARTED | — |
| GOV-010 | Enforce Definition of Done and phase exit gates | P0 | — | — | — | Phase checklists | NOT_STARTED | — |

---

## 2. Platform and Architecture

| ID | Requirement | Priority | Frontend target | Backend target | DB deps | Planned tests | Status | Evidence |
|---|---|---|---|---|---|---|---|---|
| ARCH-001 | Modular monolith with all 23 required backend modules and 16 frontend feature modules | P0 | `web:features/*` | `api:modules/*` | all | boundary/architecture checks | NOT_STARTED | — |
| ARCH-002 | Enforce consistent module boundaries and acyclic dependency direction | P0 | `web:features/*` | `api:modules/*` | — | dependency-cruiser/lint rule | NOT_STARTED | — |
| ARCH-003 | Shared Zod contracts keep frontend/backend DTOs and permission constants aligned | P0 | `web:lib/api` | `api:common/validation` | — | contract tests + typecheck | NOT_STARTED | — |
| ARCH-004 | Versioned REST API under `/api/v1` with consistent envelopes | P0 | `web:lib/api/client.ts` | `api:src/main.ts` | — | API integration tests | NOT_STARTED | — |
| ARCH-005 | Complete Swagger/OpenAPI documentation for every endpoint | P0 | — | `api:swagger` | — | OpenAPI snapshot/route coverage test | NOT_STARTED | — |
| ARCH-006 | Error handling with RFC 7807 responses, stable codes, no internal leakage | P0 | `web:lib/api/errors` | `api:common/errors` | — | error contract tests | NOT_STARTED | — |
| ARCH-007 | Request validation on every endpoint using Zod; unknown fields rejected | P0 | forms + resolver | `api:common/validation` | — | validation unit/integration tests | NOT_STARTED | — |
| ARCH-008 | Pagination, sorting, filtering, and search conventions on list endpoints | P0 | `web:components/shared/DataTable` | `api:common/pagination` | all list tables | int: pagination/filter/sort | NOT_STARTED | — |
| ARCH-009 | Transactional outbox and BullMQ queues for reliable async work | P0 | notification status UI | `api:workers`, `common/queue` | `outbox_events`, Redis | queue/outbox integration tests | NOT_STARTED | — |
| ARCH-010 | Separate API and worker entrypoints from one codebase | P0 | — | `api:src/worker.ts` | `outbox_events` | worker smoke/integration tests | NOT_STARTED | — |
| ARCH-011 | S3-compatible private document storage abstraction | P0 | `web:features/documents` | `api:common/storage` | `documents` | storage adapter tests | NOT_STARTED | — |
| ARCH-012 | Argon2id hashing, JWT access tokens, opaque rotating refresh tokens | P0 | `web:lib/auth` | `api:modules/auth` | `sessions`, `users` | auth unit/integration/security tests | NOT_STARTED | — |
| ARCH-013 | Structured logging with request IDs and redaction | P0 | — | `api:common/logging` | — | log redaction tests | NOT_STARTED | — |
| ARCH-014 | Health/liveness/readiness endpoints and metrics endpoint | P0 | — | `api:health` | PostgreSQL, Redis, S3 | health integration tests | NOT_STARTED | — |
| ARCH-015 | Environment-based configuration with validation; no committed secrets | P0 | `.env.example` | `api:config` | — | config validation tests | NOT_STARTED | — |
| ARCH-016 | Monorepo tooling: pnpm workspace, Turborepo, lint, format, typecheck, build | P0 | `package.json` | `package.json` | — | CI quality job | NOT_STARTED | — |

---

## 3. Authentication, Tenancy, and Authorization

| ID | Requirement | Priority | Frontend target | Backend target | DB deps | Planned tests | Status | Evidence |
|---|---|---|---|---|---|---|---|---|
| AUTH-001 | Company registration creates tenant, owner, membership, default roles, settings, trial subscription transactionally | P0 | `web:app/(auth)/register` | `api:modules/auth` | `tenants`, `users`, `memberships`, `roles`, `tenant_settings`, `subscriptions` | int:registration, e2e:01 | NOT_STARTED | — |
| AUTH-002 | User registration and invitations; invitation acceptance links or creates user and membership | P0 | `web:app/(auth)/accept-invitation` | `api:modules/auth`, `memberships` | `invitations`, `users`, `memberships` | int:invitations, e2e:03 | NOT_STARTED | — |
| AUTH-003 | Login and logout with rate limiting, generic errors, and optional tenant selection | P0 | `web:app/(auth)/login`, `select-tenant` | `api:modules/auth` | `users`, `sessions`, `memberships` | int:login/logout, e2e:02, sec:rate-limit | NOT_STARTED | — |
| AUTH-004 | Password hashing with Argon2id and tuned parameters | P0 | — | `api:modules/auth` | `users.password_hash` | unit:crypto + login tests | NOT_STARTED | — |
| AUTH-005 | Email verification with single-use hashed token | P0 | `web:app/(auth)/verify-email` | `api:modules/auth` | `verification_tokens` | int:verify-email | NOT_STARTED | — |
| AUTH-006 | Password reset with single-use hashed token and session revocation | P0 | `web:app/(auth)/forgot-password`, `reset-password` | `api:modules/auth` | `verification_tokens`, `sessions` | int:password-reset | NOT_STARTED | — |
| AUTH-007 | Refresh token rotation with token-family reuse detection | P0 | `web:lib/auth/refresh.ts` | `api:modules/auth` | `sessions` | int:refresh-rotation, sec:token-reuse | NOT_STARTED | — |
| AUTH-008 | Session invalidation on logout, password change/reset, suspension, and role change | P0 | `web:features/settings/security` | `api:modules/auth`, `users` | `sessions`, `memberships.permission_version` | int:session-invalidation | NOT_STARTED | — |
| AUTH-009 | Account, membership, and tenant suspension enforcement | P0 | `web:features/settings/members` | `api:modules/auth`, `tenants`, `memberships` | `users`, `memberships`, `tenants` | int:suspension | NOT_STARTED | — |
| AUTH-010 | User profile and session listing/revocation self-service | P0 | `web:features/settings/profile`, `security` | `api:modules/users` | `users`, `sessions` | int:profile/sessions | NOT_STARTED | — |
| TEN-001 | Tenant lifecycle and onboarding; tenant status and slug uniqueness | P0 | `web:features/settings/organization` | `api:modules/tenants` | `tenants`, `tenant_settings` | int:tenant-onboarding | NOT_STARTED | — |
| TEN-002 | Tenant context derived only from verified token; client headers never trusted | P0 | — | `api:common/tenancy` | — | sec:tenant-header-spoofing | NOT_STARTED | — |
| TEN-003 | Tenant-safe schema with composite foreign keys and forced PostgreSQL RLS | P0 | — | `api:common/database` | all tenant tables | int:rls-policies, int:composite-fk | NOT_STARTED | — |
| TEN-004 | Transaction-local tenant setting prevents pool leakage across requests | P0 | — | `api:common/database` | — | int:pool-isolation, concurrency tests | NOT_STARTED | — |
| TEN-005 | Dedicated tenant isolation test suite covers reads, writes, joins, exports, downloads, IDOR | P0 | — | — | all tenant tables | sec:tenant-isolation | NOT_STARTED | — |
| TEN-006 | Tenant settings (timezone, currency, locale, formats, notification/payroll defaults) | P1 | `web:features/settings/organization` | `api:modules/settings` | `tenant_settings` | int:settings | NOT_STARTED | — |
| RBAC-001 | Permission catalog and backend permission guards; no frontend-only security | P0 | `web:lib/permissions` (UX only) | `api:modules/permissions`, `common/rbac` | `permissions`, `role_permissions` | int:permission-matrix | NOT_STARTED | — |
| RBAC-002 | Role management: system roles, custom roles, permission and scope assignment | P0 | `web:features/settings/roles` | `api:modules/roles` | `roles`, `role_permissions`, `membership_roles` | int:roles, e2e:21 | NOT_STARTED | — |
| RBAC-003 | Organization memberships and invitation management | P0 | `web:features/settings/members` | `api:modules/memberships` | `memberships`, `invitations` | int:memberships, e2e:03 | NOT_STARTED | — |
| RBAC-004 | Seed default tenant roles: owner, admin, hr_manager, payroll_officer, recruiter, manager, employee | P0 | — | `api:modules/tenants` | `roles`, `role_permissions` | int:default-roles | NOT_STARTED | — |
| RBAC-005 | Data scopes SELF/TEAM/DEPARTMENT/LOCATION/TENANT enforced on resource policies | P0 | role-aware views | `api:common/rbac` | `employees`, `roles.scope`, `memberships` | int:data-scope matrix | NOT_STARTED | — |
| RBAC-006 | Sensitive fields (salary, bank, national ID, documents) projected only with specific permission | P0 | conditional fields | `api:common/rbac` | `employees`, `employee_bank_accounts` | sec:sensitive-field-projection | NOT_STARTED | — |
| RBAC-007 | Prevent privilege escalation and unauthorized role changes | P0 | role UI guards | `api:modules/roles` | `roles`, `membership_roles` | sec:privilege-escalation, sec:role-changes | NOT_STARTED | — |
| RBAC-008 | Prevent removal/demotion of the last tenant owner | P0 | members UI | `api:modules/memberships` | `memberships`, `membership_roles` | int:last-owner | NOT_STARTED | — |
| RBAC-009 | Permission cache with membership version invalidation on role changes | P0 | — | `api:modules/permissions` | `memberships.permission_version`, Redis | int:permission-cache | NOT_STARTED | — |

---

## 4. Organization and Employees

| ID | Requirement | Priority | Frontend target | Backend target | DB deps | Planned tests | Status | Evidence |
|---|---|---|---|---|---|---|---|---|
| ORG-001 | Department management with hierarchy, manager assignment, cycle prevention | P0 | `web:features/organization/departments` | `api:modules/organization` | `departments` | int:departments | NOT_STARTED | — |
| ORG-002 | Position/job title management | P0 | `web:features/organization/positions` | `api:modules/organization` | `positions` | int:positions | NOT_STARTED | — |
| ORG-003 | Location management with timezone | P0 | `web:features/organization/locations` | `api:modules/organization` | `locations` | int:locations | NOT_STARTED | — |
| ORG-004 | Working-day calendar and holiday management | P0 | `web:features/organization/holidays` | `api:modules/schedules` | `holidays`, `work_schedules` | int:work-calendar | NOT_STARTED | — |
| EMP-001 | Employee creation, read, update, soft delete with numbering and tenant-scoped uniqueness | P0 | `web:features/employees` | `api:modules/employees` | `employees`, `number_sequences` | int:employees, e2e:04/05 | NOT_STARTED | — |
| EMP-002 | Full employee lifecycle: hire, probation, status changes, transfer, promotion, termination, rehire | P0 | `web:features/employees/[id]/employment` | `api:modules/employees` | `employees`, `employment_history` | int:lifecycle, e2e:04/05 | NOT_STARTED | — |
| EMP-003 | Employment history with effective-dated snapshots | P0 | `web:features/employees/[id]/employment` | `api:modules/employees` | `employment_history` | int:employment-history | NOT_STARTED | — |
| EMP-004 | Transfers and promotions with approval/audit and history | P1 | `web:features/employees/[id]/employment` | `api:modules/employees` | `employment_history` | int:transfers/promotions | NOT_STARTED | — |
| EMP-005 | Termination workflow with reason, date, history, offboarding/offboarding trigger | P0 | `web:features/employees/[id]/employment` | `api:modules/employees` | `employees`, `employment_history`, `offboarding_instances` | int:termination | NOT_STARTED | — |
| EMP-006 | Employee profile fields with sensitive data encryption and masked display | P0 | `web:features/employees/[id]/overview` | `api:modules/employees` | `employees` | int:employee-profile, sec:encryption | NOT_STARTED | — |
| EMP-007 | Emergency contacts CRUD | P1 | `web:features/employees/[id]/overview` | `api:modules/employees` | `employee_emergency_contacts` | int:emergency-contacts | NOT_STARTED | — |
| EMP-008 | Bank account management with encryption and single primary account | P0 | `web:features/employees/[id]/compensation` | `api:modules/employees` | `employee_bank_accounts` | int:bank-accounts, sec:encryption | NOT_STARTED | — |
| EMP-009 | Employee document linking and document access integration | P0 | `web:features/employees/[id]/documents` | `api:modules/employees`, `documents` | `employee_documents`, `documents` | int:employee-documents | NOT_STARTED | — |
| EMP-010 | Employee list with search, filters, sorting, pagination, and scope enforcement | P0 | `web:features/employees` | `api:modules/employees` | `employees` | int:employee-list, sec:data-scope | NOT_STARTED | — |
| EMP-011 | Employee self-service profile and own records access | P0 | `web:features/employees/me` | `api:modules/employees` | `employees`, `memberships` | int:self-service, e2e:self-service | NOT_STARTED | — |
| EMP-012 | Manager team view limited to reporting subtree | P0 | `web:features/employees/team` | `api:modules/employees` | `employees.manager_id` | int:team-scope, sec:unauthorized-employee | NOT_STARTED | — |

---

## 5. Attendance and Schedules

| ID | Requirement | Priority | Frontend target | Backend target | DB deps | Planned tests | Status | Evidence |
|---|---|---|---|---|---|---|---|---|
| ATT-001 | Employee check-in creates an active attendance session | P0 | `web:features/attendance/me` | `api:modules/attendance` | `attendance_sessions` | int:check-in, e2e:06 | NOT_STARTED | — |
| ATT-002 | Employee check-out closes the active session and computes worked time | P0 | `web:features/attendance/me` | `api:modules/attendance` | `attendance_sessions`, `attendance_daily_summaries` | int:check-out, e2e:07 | NOT_STARTED | — |
| ATT-003 | Prevent duplicate active attendance sessions under concurrency | P0 | error state | `api:modules/attendance` | partial unique index on `attendance_sessions` | concurrency:duplicate-check-in | NOT_STARTED | — |
| ATT-004 | Work schedules, weekly patterns, breaks, grace periods, expected minutes | P0 | `web:features/organization/schedules` | `api:modules/schedules` | `work_schedules`, `work_schedule_days` | int:schedules | NOT_STARTED | — |
| ATT-005 | Overtime calculation per policy and schedule | P0 | `web:features/attendance/summaries` | `api:modules/attendance` | `attendance_daily_summaries` | unit:overtime, int:overtime | NOT_STARTED | — |
| ATT-006 | Absence detection job using tenant timezone, schedule, holidays, approved leave | P0 | `web:features/attendance/summaries` | `api:modules/attendance` | `attendance_daily_summaries`, `holidays`, `leave_requests` | int:absence-job, e2e:absence | NOT_STARTED | — |
| ATT-007 | Attendance adjustments with reason, approval, before/after snapshot | P0 | `web:features/attendance/adjustments` | `api:modules/attendance` | `attendance_adjustments` | int:adjustments | NOT_STARTED | — |
| ATT-008 | Attendance reports (self, team, tenant) with filters and scopes | P1 | `web:features/attendance/reports` | `api:modules/attendance`, `reports` | `attendance_daily_summaries` | int:attendance-reports | NOT_STARTED | — |
| ATT-009 | Attendance UI for self, team, and tenant with role-aware actions | P0 | `web:features/attendance` | `api:modules/attendance` | — | web:attendance tests, e2e:06/07 | NOT_STARTED | — |
| ATT-010 | Timezone-safe business-date computation (tenant timezone, DST) | P0 | date display | `api:common/time` | `attendance_sessions`, `work_schedules` | int:timezone-dst | NOT_STARTED | — |

---

## 6. Leave

| ID | Requirement | Priority | Frontend target | Backend target | DB deps | Planned tests | Status | Evidence |
|---|---|---|---|---|---|---|---|---|
| LEAVE-001 | Leave type configuration (paid/unpaid, approval, documents, limits) | P0 | `web:features/leave/policies` | `api:modules/leave` | `leave_types` | int:leave-types | NOT_STARTED | — |
| LEAVE-002 | Versioned leave policies with accrual, carryover, entitlement, waiting period | P0 | `web:features/leave/policies` | `api:modules/leave` | `leave_policies` | unit:accrual, int:leave-policies | NOT_STARTED | — |
| LEAVE-003 | Leave balances with ledger, accrual job, carryover/expiry | P0 | `web:features/leave/balances` | `api:modules/leave` | `leave_balances`, `leave_ledger` | unit:accrual, int:balances | NOT_STARTED | — |
| LEAVE-004 | Leave application with date range, materialized days, overlap and policy validation | P0 | `web:features/leave/me` | `api:modules/leave` | `leave_requests`, `leave_request_days` | int:leave-request, e2e:08 | NOT_STARTED | — |
| LEAVE-005 | Approval workflow (configurable steps) with transactional balance update | P0 | `web:features/leave/requests` | `api:modules/leave` | `leave_approvals`, `leave_balances`, `leave_ledger` | int:approve, e2e:09/11 | NOT_STARTED | — |
| LEAVE-006 | Rejection flow with note and balance release | P0 | `web:features/leave/requests` | `api:modules/leave` | `leave_approvals`, `leave_balances`, `leave_ledger` | int:reject, e2e:10 | NOT_STARTED | — |
| LEAVE-007 | Cancellation and withdrawal rules with balance reversal | P0 | `web:features/leave/me` | `api:modules/leave` | `leave_requests`, `leave_ledger` | int:cancel | NOT_STARTED | — |
| LEAVE-008 | Leave history and ledger view for employees and authorized roles | P1 | `web:features/leave/ledger` | `api:modules/leave` | `leave_requests`, `leave_ledger` | int:leave-history | NOT_STARTED | — |
| LEAVE-009 | Transactional balance updates with row locks and ledger | P0 | — | `api:modules/leave` | `leave_balances`, `leave_ledger` | concurrency:leave-balance | NOT_STARTED | — |
| LEAVE-010 | Prevent concurrent duplicate approvals and double balance deduction | P0 | — | `api:modules/leave` | `leave_requests`, `leave_approvals` | concurrency:duplicate-approval | NOT_STARTED | — |
| LEAVE-011 | Database exclusion constraint prevents overlapping pending/approved leave | P0 | error state | `api:modules/leave` | `leave_requests` exclusion constraint | int:leave-overlap | NOT_STARTED | — |
| LEAVE-012 | Working-day and holiday calculation integrated with schedules | P0 | date picker hints | `api:modules/leave`, `schedules` | `holidays`, `work_schedules` | int:working-days | NOT_STARTED | — |
| LEAVE-013 | Leave UI: balances, requests, approvals, policies, history | P0 | `web:features/leave` | `api:modules/leave` | — | web:leave tests, e2e:08-11 | NOT_STARTED | — |

---

## 7. Payroll

| ID | Requirement | Priority | Frontend target | Backend target | DB deps | Planned tests | Status | Evidence |
|---|---|---|---|---|---|---|---|---|
| PAY-001 | Configurable salary components (earnings, deductions, employer contributions) | P0 | `web:features/payroll/structure` | `api:modules/payroll` | `salary_components` | int:components | NOT_STARTED | — |
| PAY-002 | Salary structures with components, amounts/percentages/formulas, versioning | P0 | `web:features/payroll/structure` | `api:modules/payroll` | `salary_structures`, `salary_structure_components` | int:structures, e2e:12 | NOT_STARTED | — |
| PAY-003 | Employee salary assignments and component overrides | P0 | `web:features/payroll/assignments` | `api:modules/payroll` | `employee_salary_assignments`, `employee_salary_component_overrides` | int:assignments | NOT_STARTED | — |
| PAY-004 | Allowances and bonuses supported as components/adjustments | P0 | `web:features/payroll/adjustments` | `api:modules/payroll` | `salary_components`, `payroll_adjustments` | unit:allowances-bonuses | NOT_STARTED | — |
| PAY-005 | Deductions supported pre-tax/post-tax per policy | P0 | `web:features/payroll/structure` | `api:modules/payroll` | `salary_components` | unit:deductions | NOT_STARTED | — |
| PAY-006 | Versioned tax policies with brackets/config | P0 | `web:features/payroll/settings` | `api:modules/payroll` | `tax_policies`, `payroll_rule_versions` | unit:tax, int:tax-policies | NOT_STARTED | — |
| PAY-007 | Versioned pension policies (employee/employer rates, caps, basis) | P0 | `web:features/payroll/settings` | `api:modules/payroll` | `pension_policies`, `payroll_rule_versions` | unit:pension, int:pension-policies | NOT_STARTED | — |
| PAY-008 | Overtime integration from approved attendance into payroll | P0 | `web:features/payroll/runs/[id]` | `api:modules/payroll` | `attendance_daily_summaries`, `payroll_run_employees` | int:overtime-payroll | NOT_STARTED | — |
| PAY-009 | Payroll periods and payroll runs state machine | P0 | `web:features/payroll/periods`, `runs` | `api:modules/payroll` | `payroll_periods`, `payroll_runs` | int:periods/runs | NOT_STARTED | — |
| PAY-010 | Configurable payroll calculation engine with Decimal arithmetic | P0 | `web:features/payroll/runs/[id]` | `api:modules/payroll/domain` | `payroll_rule_versions`, `payroll_run_employees`, `payroll_run_lines` | unit:payroll-engine, int:calculation, e2e:13 | NOT_STARTED | — |
| PAY-011 | Independently verified calculation test cases and invariants | P0 | — | `api:modules/payroll/domain` | — | unit:golden-cases, property tests | NOT_STARTED | — |
| PAY-012 | Immutable rule versions and input snapshots captured per run | P0 | — | `api:modules/payroll` | `payroll_rule_versions`, `payroll_run_employees.input_snapshot` | int:rule-versioning | NOT_STARTED | — |
| PAY-013 | Payroll approval workflow with separation of duties and audit | P0 | `web:features/payroll/runs/[id]` | `api:modules/payroll` | `payroll_runs` | int:approval, e2e:14 | NOT_STARTED | — |
| PAY-014 | Payroll finalization with immutable snapshots; no silent recalculation | P0 | `web:features/payroll/runs/[id]` | `api:modules/payroll` | `payroll_runs`, `payroll_run_employees`, `payroll_run_lines`, `payslips` | int:finalization, e2e:15 | NOT_STARTED | — |
| PAY-015 | Payslip generation and private self-service download | P0 | `web:features/payroll/payslips` | `api:modules/payroll`, `documents` | `payslips`, `documents` | int:payslips, e2e:16, sec:payslip-access | NOT_STARTED | — |
| PAY-016 | Payroll adjustments/bonuses with approval and application to a run | P1 | `web:features/payroll/adjustments` | `api:modules/payroll` | `payroll_adjustments` | int:payroll-adjustments | NOT_STARTED | — |
| PAY-017 | Payroll recalculation only through explicit adjustment/reversal runs | P0 | UI confirmation | `api:modules/payroll` | `payroll_runs` | int:no-silent-recalc | NOT_STARTED | — |
| PAY-018 | Payroll UI: components, structures, assignments, periods, runs, payslips | P0 | `web:features/payroll` | `api:modules/payroll` | — | web:payroll tests, e2e:12-16 | NOT_STARTED | — |
| PAY-019 | Finalized payroll accessible only to authorized roles and scope | P0 | permission-aware UI | `api:modules/payroll`, `common/rbac` | `payslips`, `payroll_runs` | sec:payroll-access | NOT_STARTED | — |

---

## 8. Recruitment, Onboarding, Offboarding

| ID | Requirement | Priority | Frontend target | Backend target | DB deps | Planned tests | Status | Evidence |
|---|---|---|---|---|---|---|---|---|
| REC-001 | Job requisitions CRUD with workflow status | P1 | `web:features/recruitment/jobs` | `api:modules/recruitment` | `job_requisitions` | int:jobs | NOT_STARTED | — |
| REC-002 | Candidate records with resume document and duplicate handling | P1 | `web:features/recruitment/candidates` | `api:modules/recruitment` | `candidates`, `documents` | int:candidates | NOT_STARTED | — |
| REC-003 | Applications pipeline with stages and status transitions | P1 | `web:features/recruitment/applications` | `api:modules/recruitment` | `applications` | int:applications, e2e:17 | NOT_STARTED | — |
| REC-004 | Interview scheduling with interviewer assignment and conflict checks | P1 | `web:features/recruitment/interviews` | `api:modules/recruitment` | `interviews` | int:interviews, e2e:18 | NOT_STARTED | — |
| REC-005 | Interview feedback, scoring, and recommendation | P1 | `web:features/recruitment/interviews` | `api:modules/recruitment` | `interviews` | int:feedback | NOT_STARTED | — |
| REC-006 | Offer creation, approval/status, expiry, and document | P1 | `web:features/recruitment/offers` | `api:modules/recruitment` | `offers`, `documents` | int:offers | NOT_STARTED | — |
| REC-007 | Candidate hiring converts accepted offer into an employee and triggers onboarding | P1 | `web:features/recruitment/offers` | `api:modules/recruitment`, `employees`, `onboarding` | `offers`, `employees`, `onboarding_instances` | int:hiring, e2e:19 | NOT_STARTED | — |
| ONB-001 | Onboarding templates and task definitions | P1 | `web:features/onboarding` | `api:modules/onboarding` | `onboarding_templates`, `onboarding_template_tasks` | int:onboarding-templates | NOT_STARTED | — |
| ONB-002 | Onboarding instances and assigned tasks with due dates and completion | P1 | `web:features/onboarding` | `api:modules/onboarding` | `onboarding_instances`, `onboarding_tasks` | int:onboarding-instances | NOT_STARTED | — |
| ONB-003 | Automatic onboarding creation on employee hire | P1 | — | `api:modules/onboarding` | `onboarding_instances` | int:onboarding-trigger | NOT_STARTED | — |
| OFF-001 | Offboarding instances and checklist tasks | P1 | `web:features/offboarding` | `api:modules/offboarding` | `offboarding_instances`, `offboarding_tasks` | int:offboarding | NOT_STARTED | — |
| OFF-002 | Exit interviews and clearance completion | P1 | `web:features/offboarding/[id]` | `api:modules/offboarding` | `exit_interviews`, `offboarding_tasks` | int:exit-interviews | NOT_STARTED | — |
| OFF-003 | Offboarding integrates final settlement/payroll adjustments | P1 | `web:features/offboarding/[id]` | `api:modules/offboarding`, `payroll` | `payroll_adjustments` | int:final-settlement | NOT_STARTED | — |

---

## 9. Performance, Training, Documents, Notifications, Reports, Audit, Settings, Subscriptions

| ID | Requirement | Priority | Frontend target | Backend target | DB deps | Planned tests | Status | Evidence |
|---|---|---|---|---|---|---|---|---|
| PERF-001 | Performance cycles and goals | P1 | `web:features/performance` | `api:modules/performance` | `performance_cycles`, `goals` | int:performance-cycles/goals | NOT_STARTED | — |
| PERF-002 | Self/manager/peer reviews, ratings, and completion workflow | P1 | `web:features/performance/reviews` | `api:modules/performance` | `performance_reviews`, `review_ratings` | int:reviews | NOT_STARTED | — |
| TRN-001 | Training courses and sessions | P1 | `web:features/training` | `api:modules/training` | `training_courses`, `training_sessions` | int:training-catalog | NOT_STARTED | — |
| TRN-002 | Enrollments, completion, scores, and certificates | P1 | `web:features/training/enrollments` | `api:modules/training` | `training_enrollments`, `training_certificates` | int:training-enrollment | NOT_STARTED | — |
| FILE-001 | Document upload with MIME/extension/magic-byte/size validation | P0 | `web:features/documents` | `api:modules/documents` | `documents` | int:upload-validation, sec:malicious-upload | NOT_STARTED | — |
| FILE-002 | Private S3 storage with randomized keys and checksum | P0 | — | `api:modules/documents`, `common/storage` | `documents` | int:private-storage | NOT_STARTED | — |
| FILE-003 | Authorized download via short-lived URL/stream with access log | P0 | document download action | `api:modules/documents` | `documents`, `document_access_logs` | int:download-auth, e2e:20, sec:unauthorized-download | NOT_STARTED | — |
| FILE-004 | Document categories, metadata, search, filtering, and employee links | P0 | `web:features/documents` | `api:modules/documents` | `documents`, `employee_documents` | int:document-search | NOT_STARTED | — |
| FILE-005 | Optional malware scan/quarantine workflow | P1 | document status UI | `api:modules/documents`, `workers` | `documents.status` | int:malware-scan | NOT_STARTED | — |
| FILE-006 | Document retention and soft delete with storage cleanup | P1 | admin action | `api:modules/documents`, `workers` | `documents.deleted_at` | int:retention-cleanup | NOT_STARTED | — |
| NOT-001 | In-app notifications with read/unread and notification center | P1 | `web:features/notifications` | `api:modules/notifications` | `notifications` | int:notifications | NOT_STARTED | — |
| NOT-002 | Email dispatch through queue with templates and retries | P1 | — | `api:modules/notifications`, `workers` | `outbox_events`, `notifications` | int:email-queue | NOT_STARTED | — |
| NOT-003 | Notification preferences per user/type/channel | P1 | `web:features/notifications/preferences` | `api:modules/notifications` | `notification_preferences` | int:notification-prefs | NOT_STARTED | — |
| REP-001 | Role-aware dashboard aggregates from real data | P0 | `web:features/dashboard` | `api:modules/reports` | read models across modules | int:dashboard, e2e:dashboard | NOT_STARTED | — |
| REP-002 | Operational reports across modules with filters and scopes | P1 | `web:features/reports` | `api:modules/reports` | read models | int:reports | NOT_STARTED | — |
| REP-003 | Async report exports to CSV/XLSX/PDF with download | P1 | `web:features/reports/exports` | `api:modules/reports`, `workers`, `documents` | `report_exports`, `documents` | int:exports | NOT_STARTED | — |
| AUD-001 | Audit logging of mutations and security events with redacted diffs | P0 | `web:features/settings/audit-logs` | `api:modules/audit` | `audit_logs` | int:audit-capture | NOT_STARTED | — |
| AUD-002 | Append-only audit with per-tenant hash chain and verification job | P0 | audit integrity indicator | `api:modules/audit`, `workers` | `audit_logs` | int:audit-integrity, sec:audit-tamper | NOT_STARTED | — |
| SET-001 | Tenant settings management with permission guard | P1 | `web:features/settings/organization` | `api:modules/settings` | `tenant_settings` | int:settings | NOT_STARTED | — |
| SET-002 | Branding, locale, timezone, currency, and date/time formatting | P1 | settings UI + formatters | `api:modules/settings` | `tenant_settings`, `tenants` | web:formatting tests | NOT_STARTED | — |
| SUB-001 | Subscription plans and feature catalog | P1 | `web:features/settings/subscription` | `api:modules/subscriptions` | `plans` | int:plans | NOT_STARTED | — |
| SUB-002 | Tenant subscription lifecycle (trial, active, past due, cancelled) | P1 | subscription page | `api:modules/subscriptions` | `subscriptions` | int:subscription-lifecycle | NOT_STARTED | — |
| SUB-003 | Seat and feature enforcement at write boundaries | P1 | upgrade prompts | `api:modules/subscriptions` | `subscriptions`, `memberships`, `employees` | int:seat-limits | NOT_STARTED | — |
| SUB-004 | Subscription invoices listing and records | P2 | subscription page | `api:modules/subscriptions` | `subscription_invoices` | int:invoices | NOT_STARTED | — |

---

## 10. Frontend and API Integration

| ID | Requirement | Priority | Frontend target | Backend target | DB deps | Planned tests | Status | Evidence |
|---|---|---|---|---|---|---|---|---|
| UI-001 | Consistent navigation with responsive sidebar and route structure for all modules | P0 | `web:app/(app)/layout.tsx`, `components/shared` | — | — | web:navigation tests, e2e navigation | NOT_STARTED | — |
| UI-002 | Role-aware dashboards for owner/admin, HR, payroll, recruiter, manager, employee | P0 | `web:features/dashboard` | `api:modules/reports` | all read models | e2e:dashboard per role | NOT_STARTED | — |
| UI-003 | Reusable data tables with search, filtering, sorting, pagination | P0 | `web:components/shared/DataTable` | `api:common/pagination` | all list tables | web:table tests | NOT_STARTED | — |
| UI-004 | Consistent forms with React Hook Form + Zod and server error mapping | P0 | `web:components/shared/Form` | `api:common/validation` | — | web:form tests | NOT_STARTED | — |
| UI-005 | Loading, empty, error, and forbidden states on every page | P0 | `web:components/shared/*State` | — | — | web:state tests | NOT_STARTED | — |
| UI-006 | Dialogs, confirmation dialogs, and toast notifications for actions | P0 | `web:components/shared` | — | — | web:dialog/toast tests | NOT_STARTED | — |
| UI-007 | Charts rendered with Recharts from real API data | P1 | `web:features/dashboard`, `reports` | `api:modules/reports` | read models | web:chart tests | NOT_STARTED | — |
| UI-008 | Accessible UI (keyboard, focus, labels, ARIA, contrast) | P0 | all web | — | — | axe tests + manual audit | NOT_STARTED | — |
| UI-009 | No dead buttons, empty links, placeholder screens, or fake data in production | P0 | all web | — | — | E2E + code scan | NOT_STARTED | — |
| UI-010 | Separate experiences and permissions visibility for all required roles | P0 | role-aware nav/actions | `api:common/rbac` | — | web:permission-visibility, e2e per role | NOT_STARTED | — |
| API-001 | Central API client with auth handling, credentials, cancellation | P0 | `web:lib/api/client.ts` | — | — | web:api-client tests | NOT_STARTED | — |
| API-002 | Token refresh single-flight and normalized errors | P0 | `web:lib/auth` | `api:modules/auth` | `sessions` | web:refresh tests, int:refresh | NOT_STARTED | — |
| API-003 | Structured request/response validation shared with backend | P0 | `web:lib/api` | `api:common/validation` | — | contract tests | NOT_STARTED | — |
| API-004 | Query caching, invalidation, pagination, and safe retries | P0 | `web:lib/api/queries` | — | — | web:query tests | NOT_STARTED | — |
| API-005 | Mutation handling with loading, success, error, and optimistic UI where safe | P0 | `web:lib/api/mutations` | — | — | web:mutation tests | NOT_STARTED | — |
| API-006 | Every endpoint documented in Swagger; every table uses real API data | P0 | — | `api:swagger` | — | OpenAPI coverage + e2e | NOT_STARTED | — |

---

## 11. Security Verification

| ID | Requirement | Priority | Planned negative/security test | Status | Evidence |
|---|---|---|---|---|---|
| SEC-001 | Cross-tenant access rejected | P0 | `sec:cross-tenant` (API, joins, exports, files) | NOT_STARTED | — |
| SEC-002 | Unauthorized employee access rejected | P0 | `sec:employee-access` (IDOR, scope) | NOT_STARTED | — |
| SEC-003 | Unauthorized payroll/payslip access rejected | P0 | `sec:payroll-access` | NOT_STARTED | — |
| SEC-004 | Unauthorized role changes rejected | P0 | `sec:role-change` | NOT_STARTED | — |
| SEC-005 | Privilege escalation prevented | P0 | `sec:privilege-escalation` | NOT_STARTED | — |
| SEC-006 | Refresh token reuse revokes family and is rejected | P0 | `sec:refresh-reuse` | NOT_STARTED | — |
| SEC-007 | Expired access/refresh tokens rejected | P0 | `sec:expired-tokens` | NOT_STARTED | — |
| SEC-008 | Invalid/revoked sessions rejected | P0 | `sec:invalid-session` | NOT_STARTED | — |
| SEC-009 | Malicious file uploads rejected (type, size, magic bytes, content) | P0 | `sec:malicious-upload` | NOT_STARTED | — |
| SEC-010 | Unauthorized document downloads rejected and audited | P0 | `sec:document-download` | NOT_STARTED | — |
| SEC-011 | SQL injection prevented (Prisma/parameterized raw SQL) | P0 | `sec:sql-injection` | NOT_STARTED | — |
| SEC-012 | XSS prevented (escaping, CSP, no unsafe HTML) | P0 | `sec:xss` | NOT_STARTED | — |
| SEC-013 | CSRF mitigated for cookie-authenticated endpoints | P0 | `sec:csrf` | NOT_STARTED | — |
| SEC-014 | Rate-limit bypass prevented | P0 | `sec:rate-limit` | NOT_STARTED | — |
| SEC-015 | Concurrent business operations remain consistent | P0 | `sec:concurrency` (attendance, leave, payroll) | NOT_STARTED | — |
| SEC-016 | Sensitive data exposure prevented (API, logs, errors, audit) | P0 | `sec:pii-exposure`, log scan | NOT_STARTED | — |
| SEC-017 | Audit log integrity enforced and tamper-evident | P0 | `sec:audit-integrity` | NOT_STARTED | — |
| SEC-018 | IDOR prevented on all object endpoints | P0 | `sec:idor` | NOT_STARTED | — |

---

## 12. Testing and QA Audit

| ID | Requirement | Priority | Planned location/test | Status | Evidence |
|---|---|---|---|---|---|
| TST-001 | Backend unit tests for domain logic (payroll, leave, schedules, policies) | P0 | `apps/api/test/unit/**` | NOT_STARTED | — |
| TST-002 | Backend service and controller tests | P0 | `apps/api/test/**` | NOT_STARTED | — |
| TST-003 | Backend integration and database tests against real PostgreSQL/Redis | P0 | `apps/api/test/integration/**` | NOT_STARTED | — |
| TST-004 | Authorization tests (permissions, scopes, field redaction) | P0 | `apps/api/test/security/authz/**` | NOT_STARTED | — |
| TST-005 | Tenant isolation tests | P0 | `apps/api/test/security/tenant-isolation/**` | NOT_STARTED | — |
| TST-006 | Frontend component, form, navigation, permission-visibility, error-state tests | P0 | `apps/web/src/**/*.test.tsx`, `e2e` | NOT_STARTED | — |
| TST-007 | Playwright E2E coverage of all 22 required workflows (see Section 13) | P0 | `apps/web/e2e/**` | NOT_STARTED | — |
| TST-008 | Edge-case tests: missing/invalid/duplicate data, boundaries, timezones, empty/large sets | P0 | unit/integration/API suite | NOT_STARTED | — |
| TST-009 | Failure-injection tests: database, Redis, storage, queue failures | P0 | integration/failure suite | NOT_STARTED | — |
| TST-010 | Execute real commands and record exact counts/output/evidence | P0 | `docs/TESTING.md`, CI logs | NOT_STARTED | — |
| TST-011 | Coverage thresholds: ≥85% overall; ≥95% payroll/leave/auth/tenancy | P0 | CI coverage report | NOT_STARTED | — |
| TST-012 | Regression suites after every fix; no weakening/deleting failing tests | P0 | CI + review | NOT_STARTED | — |
| QA-001 | Complete QA inventory of routes, pages, components, forms, buttons, APIs, tables, permissions, jobs, integrations | P0 | `docs/FINAL_QA_REPORT.md` Phase 1 | NOT_STARTED | — |
| QA-002 | Functional verification of every workflow against real database records | P0 | `docs/FINAL_QA_REPORT.md` Phase 2 | NOT_STARTED | — |
| QA-003 | Negative testing: unauthorized, invalid, duplicate, concurrent, expired, cross-tenant, uploads, boundaries, money | P0 | `docs/FINAL_QA_REPORT.md` Phase 3 | NOT_STARTED | — |
| QA-004 | Execute all automated suites and record command/counts/errors/resolution | P0 | `docs/FINAL_QA_REPORT.md` Phase 4 | NOT_STARTED | — |
| QA-005 | Reproduce, root-cause, fix, regression-test, and re-run for every defect | P0 | defect log + tests | NOT_STARTED | — |
| QA-006 | Production audit: build, migrations, config, auth, authz, isolation, storage, logging, monitoring, backup, restore, deployment | P0 | `docs/FINAL_QA_REPORT.md` Phase 6 | NOT_STARTED | — |
| QA-007 | Produce `docs/FINAL_QA_REPORT.md` with severity classification and evidence | P0 | `docs/FINAL_QA_REPORT.md` | NOT_STARTED | — |
| QA-008 | No critical/high release-blocking defects at release; explicit limitations documented | P0 | Release sign-off | NOT_STARTED | — |

---

## 13. Required E2E Workflow Checklist

All 22 workflows are mandatory. Each has a planned Playwright spec and is
`NOT_STARTED` until executed with recorded output.

| ID | Workflow | Planned spec | Status | Evidence |
|---|---|---|---|---|
| E2E-01 | Company registration | `e2e/01-registration.spec.ts` | NOT_STARTED | — |
| E2E-02 | Login and logout | `e2e/02-login-logout.spec.ts` | NOT_STARTED | — |
| E2E-03 | Employee invitation | `e2e/03-invitation.spec.ts` | NOT_STARTED | — |
| E2E-04 | Employee creation | `e2e/04-employee-create.spec.ts` | NOT_STARTED | — |
| E2E-05 | Employee update | `e2e/05-employee-update.spec.ts` | NOT_STARTED | — |
| E2E-06 | Attendance check-in | `e2e/06-attendance-check-in.spec.ts` | NOT_STARTED | — |
| E2E-07 | Attendance check-out | `e2e/07-attendance-check-out.spec.ts` | NOT_STARTED | — |
| E2E-08 | Leave application | `e2e/08-leave-apply.spec.ts` | NOT_STARTED | — |
| E2E-09 | Leave approval | `e2e/09-leave-approve.spec.ts` | NOT_STARTED | — |
| E2E-10 | Leave rejection | `e2e/10-leave-reject.spec.ts` | NOT_STARTED | — |
| E2E-11 | Leave balance update | `e2e/11-leave-balance.spec.ts` | NOT_STARTED | — |
| E2E-12 | Salary configuration | `e2e/12-salary-config.spec.ts` | NOT_STARTED | — |
| E2E-13 | Payroll calculation | `e2e/13-payroll-calc.spec.ts` | NOT_STARTED | — |
| E2E-14 | Payroll approval | `e2e/14-payroll-approve.spec.ts` | NOT_STARTED | — |
| E2E-15 | Payroll finalization | `e2e/15-payroll-finalize.spec.ts` | NOT_STARTED | — |
| E2E-16 | Payslip generation | `e2e/16-payslip.spec.ts` | NOT_STARTED | — |
| E2E-17 | Recruitment workflow | `e2e/17-recruitment.spec.ts` | NOT_STARTED | — |
| E2E-18 | Interview scheduling | `e2e/18-interview.spec.ts` | NOT_STARTED | — |
| E2E-19 | Candidate hiring | `e2e/19-hiring.spec.ts` | NOT_STARTED | — |
| E2E-20 | Document upload and download | `e2e/20-documents.spec.ts` | NOT_STARTED | — |
| E2E-21 | Role and permission management | `e2e/21-roles.spec.ts` | NOT_STARTED | — |
| E2E-22 | Cross-tenant access rejection | `e2e/22-cross-tenant.spec.ts` | NOT_STARTED | — |

---

## 14. DevOps, Seeding, and Documentation

| ID | Requirement | Priority | Target | Status | Evidence |
|---|---|---|---|---|---|
| DEV-001 | Dockerfiles for web and API/worker, multi-stage, non-root | P0 | `infra/docker/` | NOT_STARTED | — |
| DEV-002 | Docker Compose with PostgreSQL, Redis, MinIO, Mailpit, API, worker, web, Caddy | P0 | `docker-compose.yml` | NOT_STARTED | — |
| DEV-003 | `.env.example` with all configuration variables and no secrets | P0 | `.env.example` | NOT_STARTED | — |
| DEV-004 | Health checks for all services and app readiness | P0 | Compose + `/health/*` | NOT_STARTED | — |
| DEV-005 | Migration job and documented migration instructions | P0 | `infra/scripts/`, docs | NOT_STARTED | — |
| DEV-006 | GitHub Actions CI: lint, typecheck, tests, build, E2E, security, migrations | P0 | `.github/workflows/` | NOT_STARTED | — |
| DEV-007 | Production build verified for web and API/worker | P0 | CI + local | NOT_STARTED | — |
| DEV-008 | Logging and monitoring configured (structured logs, metrics, alerts) | P0 | `api:common/logging`, `/metrics` | NOT_STARTED | — |
| DEV-009 | Backup strategy implemented and documented | P0 | `docs/DEPLOYMENT.md`, scripts | NOT_STARTED | — |
| DEV-010 | Restore procedure documented and actually tested | P0 | restore script + test evidence | NOT_STARTED | — |
| DEV-011 | No secrets committed; secret scanning in CI | P0 | git + CI | NOT_STARTED | — |
| DEV-012 | Deployment guide written | P0 | `docs/DEPLOYMENT.md` | NOT_STARTED | — |
| DEV-013 | No destructive DB operations against production; guarded scripts | P0 | scripts + review | NOT_STARTED | — |
| SEED-001 | Development seed: tenant, owner, HR, manager, recruiter, employees, org, schedules, leave, payroll, recruitment | P0 | `apps/api/prisma/seed.ts` | NOT_STARTED | — |
| SEED-002 | Seed is idempotent, fictional, uses no production credentials; test data separate | P0 | seed scripts | NOT_STARTED | — |
| DOCS-001 | Maintain complete docs set listed in master prompt | P0 | `docs/*` | NOT_STARTED | — |
| DOCS-002 | API documentation generated/maintained | P0 | `docs/API_DOCUMENTATION.md` | NOT_STARTED | — |
| DOCS-003 | Security documentation and review results | P0 | `docs/SECURITY.md` | NOT_STARTED | — |
| DOCS-004 | Testing strategy and execution evidence | P0 | `docs/TESTING.md` | NOT_STARTED | — |
| DOCS-005 | Deployment, migration, backup, restore documentation | P0 | `docs/DEPLOYMENT.md` | NOT_STARTED | — |
| DOCS-006 | Development log maintained per phase | P0 | `docs/DEVELOPMENT_LOG.md` | NOT_STARTED | — |
| DOCS-007 | Known issues register maintained | P0 | `docs/KNOWN_ISSUES.md` | NOT_STARTED | — |
| DOCS-008 | Final completion report with actual counts/evidence | P0 | `docs/FINAL_COMPLETION_REPORT.md` | NOT_STARTED | — |
| DOCS-009 | Update docs, traceability, and evidence whenever implementation changes | P0 | all docs | NOT_STARTED | — |

---

## 15. Reporting and Approval Gate

- No SRS requirement can be finalized or verified until the SRS is supplied and
  mapped (`GOV-001`).
- No implementation begins until architecture approval (`GOV-002`).
- Statuses will only advance with corresponding code, migrations, tests, and
  executed evidence.
- Per-phase updates must append evidence paths and test command outputs; rows
  must never be marked `VERIFIED` based on inspection alone.
