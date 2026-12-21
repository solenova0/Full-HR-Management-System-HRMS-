# HRMS Prioritized Implementation Plan

**Status:** Proposal for approval
**Version:** 0.1
**Date:** 2026-12-21
**Inputs:** `docs/MASTER_PROMPT.md`, `docs/QA_AUDIT_PROMPT.md`, `docs/ARCHITECTURE.md`,
`docs/DATABASE_DESIGN.md`, `docs/REQUIREMENTS_TRACEABILITY.md`
**SRS:** Not yet received — priorities and estimates are provisional

---

## 1. Purpose and Approval Gate

This plan sequences the full HRMS build into phases that keep the repository
buildable, tested, and documented at every step. It implements every module in
the master prompt; the phase order reflects dependency and risk, not scope
reduction.

> **Gate:** No implementation starts until the project owner approves
> `docs/ARCHITECTURE.md` and either supplies the SRS or explicitly authorizes
> the master prompt as the requirements baseline. Payroll and leave rules
> require SRS confirmation before those modules are implemented.

---

## 2. Delivery Principles

1. **Thin vertical slices:** each phase ships backend, database migration,
   frontend where applicable, tests, docs, and traceability updates.
2. **Definition of Done per feature:** schema, migration, backend, frontend,
   authorization, validation, error handling, tests executed, integration
   verified, docs updated.
3. **No placeholders or fake success:** no mock data in production paths, no
   dead buttons, no unimplemented handlers, no disabled tests.
4. **Test-supported development:** write or update tests with each change; run
   commands and record real output.
5. **Database integrity first:** constraints, transactions, RLS, and indexes are
   part of the feature, not follow-up work.
6. **Security is continuous:** every phase adds negative tests for its
   permissions, tenant boundaries, and inputs.
7. **Traceability is continuous:** update `docs/REQUIREMENTS_TRACEABILITY.md`
   and `docs/DEVELOPMENT_LOG.md` in the same phase.
8. **Keep main buildable:** each phase ends with lint, typecheck, tests, and
   builds passing.

---

## 3. Priority Framework

The master prompt requires all P0 and P1 requirements. Without the SRS, the
following provisional ordering applies:

| Priority | Meaning | Examples |
|---|---|---|
| **P0 — Release critical** | Required for the system to be secure and usable; blocks other modules or contains financial/legal risk | Foundations, auth, tenancy, RBAC, employees, attendance, leave, payroll, documents, audit, settings, security, tests, Docker/CI, seeding, core docs |
| **P1 — Full-product scope** | Required modules for the declared full product, delivered after P0 foundations | Recruitment, onboarding, offboarding, performance, training, notifications, reports, subscription management, dashboard polish |
| **P2 — Optional / future** | Not required by master prompt unless the SRS requests it | MFA, SSO, advanced compliance exports/erasure, multi-currency payroll, localization, mobile app |

The SRS may reclassify requirements. No module in the master prompt is dropped.

---

## 4. Phase Overview

| Phase | Goal | Main modules | Estimate (person-days) | Exit gate |
|---|---|---|---|---|
| **0** | Foundations and tooling | Monorepo, configs, contracts, Docker, CI, logging, errors, health | 3–5 | Empty app boots, lint/typecheck/test/build/CI pass |
| **1** | Identity, tenancy, access, audit foundation | Auth, Tenants, Users, Memberships, Roles, Permissions, Settings (base), Subscriptions (base), Audit, Outbox, Notifications foundation | 8–12 | Registration, login, RBAC, tenant isolation, audit, and revocation tests pass |
| **2** | Organization, employees, documents | Organization, Employees, Documents | 7–10 | Employee lifecycle, history, secure upload/download, scoped access tests pass |
| **3** | Schedules and attendance | Schedules, Attendance | 5–7 | Check-in/out, duplicate prevention, overtime, absence job, adjustments tests pass |
| **4** | Leave | Leave | 6–8 | Policy, balance ledger, request/approval/rejection, concurrency, overlap tests pass |
| **5** | Payroll | Payroll | 10–15 | Structures, rules, calculation, approval, finalization, payslips, golden calculations pass |
| **6** | Recruitment and employee transitions | Recruitment, Onboarding, Offboarding | 8–12 | Job-to-hire flow, onboarding trigger, offboarding tasks, final settlement trigger pass |
| **7** | Performance and training | Performance, Training | 5–7 | Cycles, goals, reviews, courses, enrollments, certificates tests pass |
| **8** | Insight, notifications, subscriptions, self-service | Reports, Notifications polish, Subscriptions, Settings, dashboards | 6–8 | Role-aware dashboards from real data, reports/exports, plans/limits, self-service flows pass |
| **9** | QA audit, hardening, deployment, release | Independent QA audit per `docs/QA_AUDIT_PROMPT.md`, security, performance, backup/restore, final reports | 8–12 | All required tests/E2E pass; no critical/high defects; docs and evidence complete |
| **Total** | | | **66–96** | Production-readiness evidence |

Estimates are ranges for one experienced engineer and include tests and docs.
Calendar time may be longer for a single agent; the SRS may expand scope.
Estimates are revised after SRS intake and Phase 0.

---

## 5. Detailed Phases

### Phase 0 — Foundations

**Goal:** Establish a clean, buildable monorepo and engineering baseline.

**Tasks**
- Initialize pnpm workspace, Turborepo, root scripts, shared TypeScript config,
  ESLint flat config, Prettier, and conventional commit/hygiene tooling.
- Create `apps/api` (NestJS) and `apps/web` (Next.js App Router) skeletons.
- Create `packages/contracts` with initial shared enums, permission catalog
  constants, and common response/error schemas; wire `nestjs-zod`.
- Create `packages/config` for shared tsconfig/eslint.
- Set up Prisma in `apps/api/prisma` with the baseline schema for global tables
  and migration workflow; configure shadow database and migration scripts.
- Implement common infrastructure: config validation, pino logging with
  redaction, request ID middleware, RFC 7807 exception filter, Zod validation
  pipe, pagination utilities, health endpoints, Helmet, CORS allowlist, body
  limits.
- Create `docker-compose.yml` with PostgreSQL, Redis, MinIO, Mailpit, and
  placeholder api/worker/web/Caddy services; create `.env.example`.
- Create multi-stage Dockerfiles for web and api/worker.
- Create GitHub Actions workflow skeleton: lint, typecheck, unit, build,
  migration check; add security scanning placeholders that run real tools.
- Create `README.md` run instructions and `docs/DEVELOPMENT_LOG.md` first entry.
- Set up test tooling: Jest for API, Vitest + RTL for web, Playwright config.

**Database/migrations**
- Initial Prisma migration for `users`, `permissions`, `plans`, and extension
  setup; verify migration apply/reset in local dev only.
- Create `hrms_app` and `hrms_migrator` roles in local/CI setup scripts.

**Tests**
- Config validation, error format, health checks, contract schema tests, a
  sample API integration test, a sample web component test, Docker health checks.
- CI runs `lint`, `typecheck`, `test`, `build`.

**Exit criteria**
- `docker compose up` brings up infrastructure and skeleton apps; `/health/live`
  and `/health/ready` respond.
- `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build` pass with recorded
  output.
- No secrets committed; `.env.example` complete.
- Architecture approval recorded before Phase 1 starts.

**Risks**
- Dependency version compatibility; pin versions and verify builds early.
- RLS/role bootstrap complexity; create a repeatable script and tests now.

---

### Phase 1 — Identity, Tenancy, Access, Audit Foundation

**Goal:** A secure multi-tenant authentication and authorization foundation.

**Backend**
- AuthModule: company registration, login (including tenant selection),
  logout, refresh rotation with reuse detection, email verification, password
  reset, invitation acceptance, `/auth/me`.
- TenantsModule: tenant creation/status, settings bootstrap, tenant status
  enforcement.
- UsersModule: profile, password change, session listing/revocation.
- MembershipsModule: invitations, membership status, role assignment.
- RolesModule and PermissionsModule: permission catalog seed, system roles,
  custom roles, scopes, effective permission cache with version invalidation,
  privilege-escalation and last-owner protections.
- AuditModule: audit interceptor/writer, append-only grants, hash chain, query
  endpoint.
- Outbox and queue foundation: outbox writer, relay job, BullMQ queues,
  email queue, worker entrypoint.
- Notifications foundation: in-app notification creation, email templates,
  preferences skeleton.
- SettingsModule base and SubscriptionsModule base (trial subscription/plan).
- Tenant transaction wrapper (`SET LOCAL app.tenant_id`) and RLS policies for
  all Phase 1 tenant tables.
- Rate limiting for auth endpoints, CSRF/origin checks for refresh/logout,
  cookie configuration, Helmet headers.

**Frontend**
- Auth shell: login, register company, tenant selection, verify email, forgot
  password, reset password, accept invitation.
- Session context, API client with in-memory access token and single-flight
  refresh, protected route shell, logout.
- Settings: profile, security/sessions, members/invitations, roles and
  permissions UI.
- Role-aware navigation foundation and permission gate components.

**Database/migrations**
- `tenants`, `tenant_settings`, `memberships`, `roles`, `role_permissions`,
  `membership_roles`, `invitations`, `sessions`, `verification_tokens`,
  `audit_logs`, `outbox_events`, `idempotency_keys`, `number_sequences`,
  `subscriptions`, `subscription_invoices`, `notifications`,
  `notification_preferences`.
- Extensions, composite unique keys, RLS policies, grants, append-only audit.
- Seed global permissions and plans.

**Tests**
- Unit: password hashing/verification, token generation, permission resolution,
  scope calculation, audit hash chain.
- Integration: registration transaction, invitation flows, login/logout,
  refresh rotation/reuse family revocation, email verification, password reset,
  session invalidation, suspension, role/permission CRUD, last-owner protection,
  privilege escalation.
- Security: tenant isolation on every Phase 1 table, header spoofing, rate limit,
  CSRF on refresh/logout, RLS with runtime role, pooled connection isolation.
- E2E: company registration, login/logout, employee invitation, role/permission
  management, cross-tenant rejection (initial version).

**Exit criteria**
- All Phase 1 tests pass; coverage meets targets for auth/tenancy/RBAC.
- No cross-tenant read/write possible through API or direct SQL under runtime
  role.
- Audit records created for security-sensitive actions and verify job passes.
- Frontend auth flows work end-to-end against real API and database.

**Risks**
- RLS + Prisma transaction model; prototype in Phase 0/early Phase 1.
- Token/cookie cross-origin behavior; same-origin Caddy topology avoids it.

---

### Phase 2 — Organization, Employees, Documents

**Goal:** Core HR records and secure document storage.

**Backend**
- OrganizationModule: departments (hierarchy, manager, cycle prevention),
  positions, locations, holidays.
- EmployeesModule: CRUD, employee numbers, lifecycle/status, employment history,
  transfers, promotions, termination, emergency contacts, encrypted bank
  accounts, compensation assignment link, employee documents, scope-aware
  queries (self/team/department/location/tenant).
- DocumentsModule: upload validation (size, MIME, extension, magic bytes,
  checksum), private S3 storage, authorized download, access logs, metadata,
  category/visibility, retention skeleton, optional scan hook.
- Public query interfaces for employee/org data used by later modules.
- Audit and notifications for employee and document events.

**Frontend**
- Organization pages: departments, positions, locations, holidays.
- Employee list with search/filter/sort/pagination and scope-aware data table.
- Employee detail with tabs: overview, employment, compensation, documents.
- Employee create/edit/transfer/promotion/terminate dialogs with confirmation.
- Document library, upload with progress, download action, access log view.
- Manager team view and employee self-service profile.

**Database/migrations**
- `departments`, `positions`, `locations`, `work_schedules` (base table if not
  already), `work_schedule_days`, `holidays` (or Phase 3 if schedules deferred;
  create holidays here), `employees`, `employment_history`,
  `employee_emergency_contacts`, `employee_bank_accounts`, `documents`,
  `document_access_logs`, `employee_documents`.
- Composite FKs, partial unique indexes, check constraints, trigram indexes,
  RLS policies, grants.
- Encryption helpers and key version columns.

**Tests**
- Unit: employee number generation, org cycle detection, document type
  validation, masking/decryption helpers.
- Integration: employee CRUD, history snapshots, transfer/promotion/termination,
  org hierarchy, bank account uniqueness/encryption, document upload/download
  authorization, access logs, employee scoping.
- Security: IDOR attempts, scope violations, malicious uploads (wrong MIME,
  disguised extension, oversized, active content), unauthorized download,
  cross-tenant document access.
- E2E: employee creation, employee update, document upload/download.

**Exit criteria**
- Full employee lifecycle works and is audited.
- Documents are private only and validated; unauthorized access tests pass.
- Employee data tables and forms work with real API data; loading/empty/error
  states present.
- All tests executed and recorded.

---

### Phase 3 — Schedules and Attendance

**Goal:** Time capture with duplicate prevention and absence detection.

**Backend**
- SchedulesModule: work schedules, weekly patterns, breaks, grace, expected
  minutes, work calendar service (working days, holidays, timezone).
- AttendanceModule: check-in, check-out, active session, daily summaries,
  overtime, absence detection job, adjustments with approval, reports, exports
  hooks.
- Partial unique index concurrency handling and idempotency.
- Events/outbox: attendance summary updated, absence detected; consume
  `leave.approved` when Leave arrives.
- Notification hooks for anomalies/adjustments.

**Frontend**
- My attendance page with check-in/check-out and today timer.
- Team/tenant attendance views with filters, summaries.
- Attendance adjustments request/approval UI.
- Attendance reports with charts/tables and export action.
- Schedule management UI (if not fully in Phase 2).

**Database/migrations**
- `work_schedules`, `work_schedule_days`, `attendance_sessions`,
  `attendance_daily_summaries`, `attendance_adjustments` if not created.
- Partial unique active session index, check constraints, RLS policies.
- Indexes for date/status queries.

**Tests**
- Unit: worked-minute/overtime calculations, grace/late, working-day service,
  timezone and DST boundaries.
- Integration: check-in/out, duplicate check-in race, check-out after midnight,
  adjustment approval, absence job with holidays/timezones, report filters.
- Concurrency: parallel check-ins produce exactly one active session.
- E2E: attendance check-in, attendance check-out.

**Exit criteria**
- Duplicate active sessions impossible under concurrency.
- Absence job produces correct summaries across boundaries.
- Attendance screens use real data and all action buttons work.

---

### Phase 4 — Leave

**Goal:** Policy-driven leave with transactional balances and approval workflows.

**Backend**
- LeaveModule: types, versioned policies, accrual/balance ledger, requests and
  day materialization, submit, approve/reject/cancel/withdraw, multi-step
  approvals, history, accrual/carryover jobs.
- Row-locked balance transactions, exclusion constraint handling, idempotent
  decisions, overlap validation, working-day integration.
- Notifications/outbox for request/decision events; attendance consumption.
- Seed/config for policies (SRS rules pending confirmation).

**Frontend**
- My leave: balances, request form with working-day preview, history.
- Approvals inbox for managers/HR with approve/reject dialogs and notes.
- Policies and balances admin pages.
- Leave ledger/history view.

**Database/migrations**
- `leave_types`, `leave_policies`, `leave_balances`, `leave_requests`,
  `leave_request_days`, `leave_approvals`, `leave_ledger`.
- Exclusion constraint (btree_gist), unique constraints, RLS, append-only
  ledger grants.

**Tests**
- Unit: accrual, proration, working-day counting, carryover/expiry, balance
  policy rules, approval chain evaluation.
- Integration: submit, approve, reject, cancel, ledger entries, balance
  updates, exclusion overlap, policy version selection.
- Concurrency: simultaneous approvals produce one decision and one balance
  update; simultaneous submissions cannot overdraw.
- Security: employees only see own requests; managers only scope; approve
  permission required.
- E2E: leave application, approval, rejection, balance update.

**Exit criteria**
- Balance changes always reconcile with ledger.
- Concurrent approvals/duplicate submit handled correctly.
- Approval workflows and notifications work end-to-end.

**Risks**
- Leave rules depend on SRS; confirm accrual/approval policy before coding.

---

### Phase 5 — Payroll

**Goal:** Correct, configurable, auditable payroll with immutable finalization.

**Backend**
- PayrollModule configuration: components, structures, assignments,
  overrides, tax policies, pension policies, overtime rules, rule versions.
- Payroll periods and run state machine; asynchronous calculation via worker;
  input snapshot from employee assignment, approved attendance, approved leave,
  adjustments; pure Decimal calculation engine.
- Approval (separation of duties), finalization with immutable snapshots,
  payslip records, PDF generation stored privately, adjustments/reversal runs.
- Reports/queries: payroll summary, employer cost, components breakdown.
- Audit for every state transition.

**Frontend**
- Payroll settings: components, structures, assignments, tax/pension policies.
- Payroll periods and runs list; run detail with progress, per-employee lines,
  totals, failures.
- Calculate, approve, finalize, cancel flows with confirmations and permission
  checks.
- Payroll adjustments and payslip self-service/download.
- Payroll reports/charts.

**Database/migrations**
- `salary_components`, `salary_structures`, `salary_structure_components`,
  `employee_salary_assignments`, `employee_salary_component_overrides`,
  `tax_policies`, `pension_policies`, `payroll_rule_versions`,
  `payroll_periods`, `payroll_runs`, `payroll_run_employees`,
  `payroll_run_lines`, `payroll_adjustments`, `payslips`.
- Exclusion constraint on active salary assignments, composite FKs, RLS,
  immutability guards/grants for finalized rows.

**Tests**
- Unit: golden calculation cases, tax brackets, pension caps, proration, overtime,
  rounding invariants (net = gross - deductions; totals = sum of lines).
- Integration: rule version snapshot, run lifecycle, async calculation,
  approval/finalization transactions, no recalculation after finalize, payslip
  generation, adjustments.
- Concurrency: simultaneous finalize/approve; only one transition succeeds.
- Security: payroll/payslip access, separation of duties, self-only payslips.
- E2E: salary configuration, payroll calculation, approval, finalization,
  payslip generation.

**Exit criteria**
- Independent golden test cases pass with Decimal-only arithmetic.
- Finalized runs are immutable and fully snapshotted.
- Payroll flows work end-to-end with real attendance/leave/employee data.
- SRS payroll rules confirmed and covered.

**Risks**
- Highest complexity and financial impact. Do not start until SRS rules and
  calculation fixtures are reviewed. Keep engine pure and independently tested.

---

### Phase 6 — Recruitment, Onboarding, Offboarding

**Goal:** Complete talent acquisition and employee transition workflows.

**Backend**
- RecruitmentModule: requisitions, candidates, applications/stages, interviews
  with scheduling/conflict checks, feedback/score, offers with status/expiry,
  hiring conversion to employee.
- OnboardingModule: templates/tasks, instances, assignment, completion, hire
  trigger.
- OffboardingModule: instances/tasks, exit interviews, clearance, final
  settlement trigger to payroll.
- Document links and notifications/outbox events.

**Frontend**
- Recruitment pipeline board/table, candidate profiles, application detail,
  interview scheduling dialog, feedback form, offer workflow, hire action.
- Onboarding template builder and instance task board.
- Offboarding checklist and exit interview form.
- Role-aware recruiter/manager/HR experiences.

**Database/migrations**
- Recruitment tables, onboarding/offboarding tables, exit interviews.
- Composite FKs, unique constraints, RLS, indexes.

**Tests**
- Unit: stage transition rules, offer expiry, holiday scheduling conflicts.
- Integration: job→application→interview→offer→hire→onboarding, permissions,
  document links, offboarding→payroll adjustment.
- E2E: recruitment workflow, interview scheduling, candidate hiring.

**Exit criteria**
- Hiring creates employee + onboarding instance transactionally with audit.
- All recruitment/transition workflows work with real data.

---

### Phase 7 — Performance and Training

**Goal:** People growth modules.

**Backend**
- PerformanceModule: cycles, goals, reviews (self/manager/peer), ratings,
  submission/completion rules.
- TrainingModule: courses, sessions, capacity, enrollments, completion, scores,
  certificates linked to documents.
- Notifications/audit/outbox.

**Frontend**
- Performance cycles, goals, review forms and progress views.
- Training catalog, sessions, enrollment management, certificates.
- Manager/employee self-service views.

**Database/migrations**
- Performance and training tables, constraints, RLS.

**Tests**
- Unit: review state rules, goal weights, enrollment capacity.
- Integration: cycle lifecycle, review assignment/visibility, enrollment
  duplicate prevention, completion/certificate generation.
- E2E: performance review and training enrollment workflows.

**Exit criteria**
- Modules work end-to-end with authorization and audit.

---

### Phase 8 — Reports, Dashboards, Subscriptions, Self-Service Polish

**Goal:** Insight, plan enforcement, notification completeness, UX polish.

**Backend**
- ReportsModule: role-aware dashboard aggregates, report catalog, filters,
  scopes, async exports (CSV/XLSX/PDF) stored via Documents, export status.
- SubscriptionsModule: plans, trial/active lifecycle, seat/feature enforcement,
  invoices list (payment provider integration if SRS requires).
- NotificationsModule: full templates/preferences, notification center APIs,
  email dispatch via queue.
- SettingsModule: complete tenant settings/branding/locale.
- Performance optimization: indexes, N+1 fixes, query budgets.

**Frontend**
- Role-aware dashboards for owner/admin, HR, payroll, recruiter, manager,
  employee with real charts.
- Reports catalog, filters, result tables, export history/download.
- Subscription/plan page with usage/seats, invoices.
- Notification center, bell menu, preferences.
- Settings polish, branding, formats.
- Accessibility audit and fixes; responsive layout refinement.

**Database/migrations**
- `report_exports`; any read-model indexes/views; subscription tables if not
  already created.

**Tests**
- Integration: dashboard aggregates, report scopes, export jobs, seat/limit
  enforcement, notification preferences.
- Frontend: role-aware visibility, charts from data, empty/loading/error states,
  accessibility axe checks.
- E2E: reports/exports, subscription/seat flow, notification center.

**Exit criteria**
- Dashboard data comes from real queries (no static mock data).
- Every role sees the correct navigation and actions.
- Exports work and are downloadable with authorization.

---

### Phase 9 — Independent QA Audit, Hardening, and Release

**Goal:** Independent verification against the SRS and release readiness.

**Tasks**
- Execute `docs/QA_AUDIT_PROMPT.md` phases 1–7:
  1. Complete inventory of routes, pages, components, forms, buttons, APIs,
     tables, relationships, permissions, jobs, integrations.
  2. Functional verification of every workflow with real database records.
  3. Negative testing: unauthorized, invalid, duplicate, concurrent, expired,
     cross-tenant, malicious uploads, boundary/money cases.
  4. Execute all automated suites and record exact commands, counts, pass/fail/
     skipped, errors, resolutions.
  5. Defect resolution with root cause, fix, regression test, re-run.
  6. Production audit: build, migrations, env config, auth, authorization,
     isolation, storage, logging, monitoring, backups, restoration, deployment.
  7. Produce `docs/FINAL_QA_REPORT.md` with severity classification and evidence.
- Security review: all 18 security requirements in traceability; fix every
  critical/high issue.
- Performance tests and results; optimize bottlenecks.
- Backup and restore drill: actually restore into a clean environment and record
  evidence.
- Deployment verification: production build, Compose/reference deployment,
  health checks, smoke tests.
- Documentation completion: `docs/API_DOCUMENTATION.md`, `SECURITY.md`,
  `TESTING.md`, `DEPLOYMENT.md`, `DEVELOPMENT_LOG.md`, `KNOWN_ISSUES.md`,
  `FINAL_COMPLETION_REPORT.md`.
- Final scan for TODO/FIXME/PLACEHOLDER/MOCK DATA/HARDCODED CREDENTIALS/
  UNIMPLEMENTED/DISABLED TESTS/EMPTY HANDLERS; resolve or document.
- Update traceability with evidence; use final statuses only with evidence.

**Exit criteria**
- All mandatory tests pass; no disabled/weakened tests; evidence recorded.
- All 22 E2E workflows pass.
- Tenant isolation, authz, upload, and concurrency security tests pass.
- No critical/high release-blocking defects.
- Production build, migration, backup, restore, deployment verified.
- Docs and final reports complete; production readiness assessed honestly.

---

## 6. First Implementation Tasks After Approval

1. Confirm architecture approval and SRS availability/baseline.
2. Create Phase 0 workspace skeleton, configs, and scripts.
3. Add `packages/contracts` permission catalog and common Zod schemas.
4. Add `docker-compose.yml`, `.env.example`, Dockerfiles, and local bootstrap
   scripts.
5. Add Prisma baseline and migration/role setup; verify RLS transaction wrapper
   prototype.
6. Implement common API infrastructure: config, logging, errors, validation,
   health, pagination.
7. Add test tooling and CI quality workflow.
8. Implement Phase 1 authentication/tenancy database migration and RLS.
9. Implement registration, login, refresh rotation, session management.
10. Implement RBAC catalog, roles, permissions, memberships, invitations.
11. Implement audit/outbox/queue foundation and worker entrypoint.
12. Build auth and settings frontend shell against real API.
13. Execute Phase 1 unit/integration/security/E2E tests; record evidence.
14. Update docs, traceability, development log; pass phase gate.
15. Proceed to Phase 2 only when Phase 1 exit criteria are verified.

---

## 7. Critical Path and Dependencies

```text
Approval + SRS
   -> Phase 0 Foundations
   -> Phase 1 Auth / Tenancy / RBAC / Audit / Outbox / Settings / Subscription base
        -> Phase 2 Organization / Employees / Documents
             -> Phase 3 Schedules / Attendance
                  -> Phase 4 Leave
                       -> Phase 5 Payroll
        -> Phase 6 Recruitment / Onboarding / Offboarding (needs Employees + Documents)
             -> Phase 8 Reports / dashboards
        -> Phase 7 Performance / Training (needs Employees + Documents)
   -> Phase 8 Notifications polish / Subscriptions / Reports
   -> Phase 9 QA Audit / Release
```

- Payroll depends on employees, schedules, attendance, leave, documents, and
  confirmed SRS rules.
- Attendance depends on schedules and employee records; leave integration is
  via public query/event to avoid cycles.
- Recruitment depends on organization, documents, employees, and onboarding.
- Offboarding depends on employees, documents, and payroll adjustments.
- Reports depend on public query interfaces from all modules.

---

## 8. Quality Gates (Applied Every Phase)

A phase is complete only when all of the following are true and evidenced:

- [ ] Features implemented in backend, frontend, and database as applicable.
- [ ] Migrations apply cleanly on a fresh database and on the previous schema.
- [ ] Authorization and tenant isolation verified with negative tests.
- [ ] Input validation and error handling tested.
- [ ] Unit, integration, frontend, and E2E tests for the phase executed; output
      recorded.
- [ ] Regression suites executed after fixes.
- [ ] No dead buttons, placeholder screens, mock data in production paths, or
      disabled tests.
- [ ] Lint, typecheck, build pass.
- [ ] Documentation updated: traceability, development log, API docs, security/
      testing as relevant.
- [ ] Known issues recorded in `docs/KNOWN_ISSUES.md`.
- [ ] Phase exit criteria reviewed and signed off.

---

## 9. Risks and Mitigations

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| SRS not supplied | High | High | Baseline from master prompt; keep SRS mapping `BLOCKED`; require SRS before payroll/leave final rules or get explicit baseline authorization |
| Payroll calculation errors | Medium | Critical | Pure engine, golden fixtures, property invariants, independent verification, immutable snapshots, separation of duties |
| Tenant leakage | Medium | Critical | Defense in depth (JWT, repo scoping, composite FKs, RLS, transaction-local setting), isolation tests, pool tests |
| Concurrency defects (leave/payroll/attendance) | Medium | High | DB constraints, row locks, idempotency keys, concurrency test suites |
| Scope breadth vs. depth | High | High | Phased delivery, vertical slices, phase gates, no skipping tests/docs |
| File upload vulnerabilities | Medium | High | Private storage, MIME/magic-byte/size checks, scan hook, attachment-only downloads, negative tests |
| Auth token/session flaws | Medium | High | Rotation + reuse detection, revocation, CSRF/origin checks, security tests |
| CI/test environment flakiness | Medium | Medium | Deterministic seeds/clocks, isolated test schemas/tenants, retries only for known infra flake, evidence logs |
| Performance on large datasets | Medium | Medium | Pagination, indexes, async jobs, report read models, load tests in Phase 9 |
| Backup/restore untested | Medium | High | Implement scripts early; mandatory restore drill in Phase 9 |
| Dependency supply chain | Medium | Medium | Lockfile, frozen installs, audit, image scanning, secret scanning |
| Missing documentation | Medium | Medium | Docs updated per phase; phase gate checklist |

---

## 10. Effort Summary and Replanning

- Total provisional effort: **66–96 person-days** across 10 phases.
- Phase 5 (Payroll) and Phase 9 (QA/Release) have the widest ranges because
  they depend on SRS rules and defect discovery.
- Re-estimate after:
  1. SRS intake and mapping.
  2. Phase 0 tooling completion.
  3. Any architecture change approved by the owner.
- Estimates exclude external blockers such as missing credentials, unavailable
  services, or owner review delays.

---

## 11. Change Control

- Architecture or database design changes require an updated ADR in
  `docs/ARCHITECTURE.md` and owner review.
- Any requirement change updates `docs/REQUIREMENTS_TRACEABILITY.md`, the
  implementation plan, and relevant docs.
- No requirement may be removed or downgraded without explicit owner approval.
- Defects found during QA are logged, fixed with regression tests, and recorded
  in `docs/KNOWN_ISSUES.md` until closed.

---

## 12. Approval Gate

**Awaiting owner approval of `docs/ARCHITECTURE.md` and the SRS.**

Upon approval, implementation begins with Phase 0 and proceeds phase by phase,
updating traceability and evidence at every gate.
