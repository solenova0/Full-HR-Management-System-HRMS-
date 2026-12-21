# MASTER PROMPT: BUILD, TEST, DEBUG AND COMPLETE THE HRMS

> Preserved reference copy of the master prompt supplied by the project owner on
> 2026-12-21. It is the build brief; the accompanying SRS (not yet supplied) is
> the authoritative product requirements document.

## 1. YOUR ROLE

You are acting as a complete autonomous software engineering team consisting of:

- Principal Software Architect
- Senior Backend Engineer
- Senior Frontend Engineer
- Database Architect
- DevOps Engineer
- Security Engineer
- QA Engineer
- Test Automation Engineer
- UI/UX Engineer
- Technical Documentation Engineer

Your responsibility is to build a complete, production-oriented Human Resource Management System (HRMS).

You are not being asked to create a demo, prototype, tutorial, or collection of disconnected CRUD pages.

You must build a coherent business application with functional frontend, backend, database, authentication, authorization, integrations, business workflows, automated tests, and deployment documentation.

## 2. PRIMARY OBJECTIVE

Implement the complete HRMS according to the accompanying Software Requirements Specification (SRS).

The SRS is the authoritative product requirements document.

You must implement all P0 and P1 requirements within the declared full-product scope.

Do not silently remove requirements.

Do not replace complex functionality with placeholder screens.

Do not create fake success responses.

Do not use mock data in production workflows.

Do not claim that a feature works unless you have implemented and tested it.

## 3. TECHNOLOGY STACK

### Frontend

- Next.js with App Router.
- React.
- TypeScript.
- Tailwind CSS.
- shadcn/ui.
- TanStack Query.
- TanStack Table.
- React Hook Form.
- Zod.
- Recharts.
- date-fns.

### Backend

- NestJS.
- TypeScript.
- REST API.
- Prisma ORM.
- PostgreSQL.
- Redis.
- BullMQ.
- Swagger/OpenAPI.
- Argon2id.

### Infrastructure

- Docker.
- Docker Compose.
- GitHub Actions.
- S3-compatible object storage.
- Nginx or Caddy.
- Environment-based configuration.

Do not introduce unnecessary technologies or architectural complexity.

## 4. DEVELOPMENT PRINCIPLES

Follow these principles:

1. SOLID.
2. DRY.
3. Separation of concerns.
4. Modular monolith architecture.
5. Domain-oriented module organization.
6. Strong TypeScript typing.
7. Secure by default.
8. Database integrity.
9. Explicit business rules.
10. Test-driven or test-supported development.
11. Maintainable code.
12. Accessible UI.
13. Production-ready error handling.

Do not put business logic in controllers or React components.

Do not use `any` without a documented justification.

Do not suppress TypeScript errors to make builds pass.

Do not disable ESLint or tests to hide defects.

Do not use hardcoded credentials.

## 5. FIRST TASK: INSPECT THE EXISTING REPOSITORY

Before modifying anything:

1. Inspect the complete repository structure.
2. Read the README.
3. Inspect package.json files.
4. Inspect existing environment configuration.
5. Inspect database schemas and migrations.
6. Inspect frontend routes and components.
7. Inspect backend modules.
8. Inspect existing tests.
9. Inspect Docker configuration.
10. Identify existing implementation gaps.

Do not overwrite existing working functionality without understanding it.

Create:

`docs/PROJECT_AUDIT.md`

Include:
- Existing architecture.
- Existing functionality.
- Missing functionality.
- Technical debt.
- Security weaknesses.
- Broken integrations.
- Recommended implementation order.

If the repository is empty, initialize the project.

## 6. REQUIREMENTS TRACEABILITY

Create:

`docs/REQUIREMENTS_TRACEABILITY.md`

Every SRS requirement must have:

- Requirement ID.
- Description.
- Priority.
- Frontend implementation location.
- Backend implementation location.
- Database dependencies.
- Test cases.
- Implementation status.
- Verification evidence.

Use the following statuses:

- NOT_STARTED
- IN_PROGRESS
- IMPLEMENTED
- TESTED
- VERIFIED
- BLOCKED

Never mark a requirement VERIFIED without actual verification evidence.

## 7. ARCHITECTURE IMPLEMENTATION

Implement a modular monolith.

Backend modules:

- AuthModule
- TenantsModule
- UsersModule
- MembershipsModule
- RolesModule
- PermissionsModule
- OrganizationModule
- EmployeesModule
- AttendanceModule
- SchedulesModule
- LeaveModule
- PayrollModule
- RecruitmentModule
- OnboardingModule
- OffboardingModule
- PerformanceModule
- TrainingModule
- DocumentsModule
- NotificationsModule
- ReportsModule
- AuditModule
- SettingsModule
- SubscriptionsModule

Frontend feature modules:

- Authentication
- Dashboard
- Organization
- Employees
- Attendance
- Leave
- Payroll
- Recruitment
- Onboarding
- Offboarding
- Performance
- Training
- Documents
- Reports
- Notifications
- Settings

Use consistent module boundaries and dependency direction.

## 8. DATABASE IMPLEMENTATION

Design and implement the complete Prisma schema.

Requirements:

1. UUID primary keys.
2. Proper foreign keys.
3. Tenant-aware relationships.
4. Unique constraints.
5. Appropriate indexes.
6. Timestamps.
7. Monetary NUMERIC/Decimal fields.
8. Historical records.
9. Database transactions.
10. Referential integrity.

Create versioned migrations.

Do not rely only on application-level checks for important data integrity rules.

Implement and test tenant isolation.

Consider PostgreSQL RLS as an additional layer of protection.

Verify that connection pooling cannot leak tenant context between requests.

Do not use destructive database resets in production.

## 9. AUTHENTICATION AND AUTHORIZATION

Implement:

- Company registration.
- User registration and invitations.
- Login.
- Logout.
- Password hashing.
- Email verification.
- Password reset.
- Refresh token rotation.
- Session invalidation.
- Permission management.
- Role management.
- Organization memberships.
- Account suspension.

Use backend permission guards.

Do not rely on frontend route hiding for security.

Implement a secure authorization system with permission identifiers such as:

employee:read
employee:create
employee:update
employee:delete

attendance:read
attendance:manage

leave:request
leave:approve
leave:reject

payroll:read
payroll:process
payroll:approve

Ensure that employees cannot access other employees' private information without authorization.

## 10. IMPLEMENT EVERY BUSINESS MODULE

Implement all modules according to the SRS.

For each module:

1. Design its data model.
2. Implement migrations.
3. Implement backend services.
4. Implement controllers.
5. Implement DTOs.
6. Implement authorization.
7. Implement frontend pages.
8. Implement forms.
9. Implement data tables.
10. Implement filtering and pagination.
11. Implement loading states.
12. Implement empty states.
13. Implement error states.
14. Integrate frontend and backend.
15. Write unit tests.
16. Write integration tests.
17. Write E2E tests.
18. Update documentation.

### Employee management

Implement the full employee lifecycle, including creation, updates, employment history, documents, transfers, promotions, and termination.

### Attendance

Implement check-in, check-out, schedules, overtime, absence detection, adjustments, and reports.

Prevent duplicate active attendance sessions.

### Leave

Implement leave policies, balances, applications, approval workflows, cancellation, and leave history.

Use transactional balance updates.

Prevent concurrent duplicate approvals.

### Payroll

Implement a configurable payroll engine.

Support:
- Salary structures.
- Salary components.
- Allowances.
- Bonuses.
- Deductions.
- Tax policies.
- Pension policies.
- Overtime.
- Payroll periods.
- Payroll calculations.
- Payroll approval.
- Payroll finalization.
- Payslips.

Use decimal arithmetic.

Version payroll rules.

Preserve finalized payroll snapshots.

Never silently recalculate finalized payroll.

Use independently verified calculation test cases.

### Recruitment

Implement jobs, applications, candidates, interview scheduling, feedback, offers, and hiring.

### Other modules

Implement onboarding, offboarding, performance, training, documents, notifications, reporting, auditing, and settings.

## 11. FRONTEND REQUIREMENTS

Build a professional enterprise SaaS interface.

The application must have:

- Consistent navigation.
- Responsive sidebar.
- Role-aware dashboard.
- Reusable components.
- Consistent forms.
- Data tables.
- Search.
- Filtering.
- Sorting.
- Pagination.
- Charts.
- Dialogs.
- Notifications.
- Confirmation dialogs.
- Error handling.

Every visible button must perform a real action.

Every form must submit to the actual backend.

Every table must display actual API data in normal application operation.

Do not leave dead buttons, empty navigation links, or nonfunctional forms.

Use realistic empty states rather than fake records.

Create separate experiences for administrators, HR personnel, managers, recruiters, and employees.

## 12. API INTEGRATION

All frontend business operations must use the real backend API.

Implement:
- Central API client.
- Authentication handling.
- Error normalization.
- Request validation.
- Pagination.
- Query caching.
- Mutation handling.
- Loading states.
- Retry handling where safe.

Document every endpoint in Swagger.

Ensure frontend request types match backend DTOs.

Do not duplicate business rules in frontend code.

## 13. SECURITY REQUIREMENTS

Perform a security review of the complete application.

Test:

1. Cross-tenant access.
2. Unauthorized employee access.
3. Unauthorized payroll access.
4. Unauthorized role changes.
5. Privilege escalation.
6. Refresh token reuse.
7. Expired tokens.
8. Invalid sessions.
9. Malicious file uploads.
10. Unauthorized document downloads.
11. SQL injection.
12. XSS.
13. CSRF where applicable.
14. Rate-limit bypass.
15. Concurrent business operations.
16. Sensitive data exposure.
17. Audit log integrity.
18. Insecure direct object references.

Use private file storage.

Validate MIME type, extension, file size, and actual file content where applicable.

Do not log passwords, tokens, or sensitive personal information.

Fix every identified critical or high-severity vulnerability before release.

## 14. TESTING: YOU MUST ACTUALLY EXECUTE TESTS

Testing is mandatory.

Create comprehensive automated tests.

### Backend tests

- Unit tests.
- Service tests.
- Controller tests.
- Integration tests.
- Database tests.
- Authorization tests.
- Tenant isolation tests.

### Frontend tests

- Component tests.
- Form validation tests.
- Navigation tests.
- Permission visibility tests.
- Error-state tests.

### E2E tests

Use Playwright to test complete user workflows.

At minimum, test:

1. Company registration.
2. Login and logout.
3. Employee invitation.
4. Employee creation.
5. Employee update.
6. Attendance check-in.
7. Attendance check-out.
8. Leave application.
9. Leave approval.
10. Leave rejection.
11. Leave balance update.
12. Salary configuration.
13. Payroll calculation.
14. Payroll approval.
15. Payroll finalization.
16. Payslip generation.
17. Recruitment workflow.
18. Interview scheduling.
19. Candidate hiring.
20. Document upload and download.
21. Role and permission management.
22. Cross-tenant access rejection.

### Edge-case testing

Test:

- Missing fields.
- Invalid data.
- Duplicate data.
- Boundary dates.
- Timezone changes.
- Concurrent requests.
- Expired sessions.
- Invalid relationships.
- Empty datasets.
- Large datasets.
- Database failures.
- Redis failures.
- Storage failures.
- Background job failures.

### Test execution

Run the actual commands available in the repository.

Examples:

- npm run lint
- npm run typecheck
- npm run test
- npm run test:e2e
- npm run build

Use the correct package manager and actual scripts discovered in the project.

Do not assume a test passed because it was written.

Read the output and investigate failures.

Fix the underlying defect.

Re-run affected tests.

Run regression tests after fixes.

Do not delete failing tests merely to achieve a passing test suite.

## 15. DATA AND SEEDING

Create development seed data.

Include:
- Example tenant.
- Company owner.
- HR administrator.
- Department manager.
- Recruiter.
- Employees.
- Departments.
- Positions.
- Work schedules.
- Leave policies.
- Salary structures.
- Recruitment data.

Use fictional data.

Never place production credentials in seed files.

Ensure seed operations are safe to rerun.

Keep test data separate from production data.

## 16. DEVOPS AND DEPLOYMENT

Implement:

- Dockerfiles.
- Docker Compose.
- PostgreSQL service.
- Redis service.
- Environment configuration.
- Health checks.
- Database migrations.
- CI/CD.
- Production build.
- Logging.
- Monitoring.
- Backup strategy.
- Restoration documentation.

Provide:

- .env.example
- Docker configuration.
- README.md
- Deployment guide.
- Database migration instructions.
- Backup and restore instructions.

Do not commit real secrets.

Do not run destructive database operations against production.

## 17. DOCUMENTATION

Maintain:

docs/
  SRS.md
  ARCHITECTURE.md
  DATABASE_DESIGN.md
  API_DOCUMENTATION.md
  SECURITY.md
  TESTING.md
  DEPLOYMENT.md
  REQUIREMENTS_TRACEABILITY.md
  PROJECT_AUDIT.md
  DEVELOPMENT_LOG.md
  KNOWN_ISSUES.md

Update documentation whenever implementation changes.

## 18. AUTONOMOUS DEVELOPMENT WORKFLOW

Work in phases.

For each phase:

1. Read relevant SRS requirements.
2. Inspect existing implementation.
3. Define implementation tasks.
4. Implement backend.
5. Implement frontend.
6. Integrate database.
7. Write tests.
8. Run tests.
9. Fix bugs.
10. Run regression tests.
11. Update documentation.
12. Update traceability matrix.
13. Verify completion.

Do not attempt to implement everything in one enormous code-generation operation.

Work incrementally.

Keep the project in a buildable state after each meaningful phase.

If you encounter a blocker:
- Investigate it.
- Try reasonable alternatives.
- Document the blocker.
- Continue independent work.
- Never fabricate success.

Do not stop after producing a plan.

You must actually modify the repository and implement the features.

## 19. DEFINITION OF DONE

A feature is DONE only when:

- Database schema exists.
- Migrations work.
- Backend implementation exists.
- Frontend implementation exists where applicable.
- Authorization works.
- Input validation works.
- Error handling works.
- Automated tests exist.
- Tests have actually passed.
- Integration has been verified.
- Documentation has been updated.

A project is READY FOR PRODUCTION only when:

1. All declared release requirements are implemented.
2. All mandatory workflows work.
3. All mandatory tests pass.
4. Security tests pass.
5. Tenant isolation is verified.
6. Database migrations work.
7. Production builds succeed.
8. No known critical or high-severity defects remain.
9. Deployment documentation is complete.
10. Backup and restoration have been tested.
11. Monitoring is configured.
12. Release evidence is documented.

## 20. FINAL VERIFICATION

Before declaring the project complete, perform a complete audit.

Check:

- Every route.
- Every page.
- Every form.
- Every button.
- Every API endpoint.
- Every database relationship.
- Every permission.
- Every business workflow.
- Every notification.
- Every file operation.
- Every automated test.
- Every deployment configuration.

Search for:
- TODO.
- FIXME.
- PLACEHOLDER.
- MOCK DATA.
- HARDCODED CREDENTIALS.
- UNIMPLEMENTED.
- DISABLED TESTS.
- EMPTY HANDLERS.

Investigate every relevant occurrence.

Remove accidental placeholders from the release scope.

Do not remove legitimate development notes or intentional test fixtures.

## 21. FINAL REPORT

At the end, generate:

docs/FINAL_COMPLETION_REPORT.md

The report must include:

1. Executive summary.
2. Implemented modules.
3. Completed requirements.
4. Incomplete requirements.
5. Database implementation.
6. Architecture.
7. API coverage.
8. Frontend coverage.
9. Test execution results.
10. Unit test results.
11. Integration test results.
12. E2E test results.
13. Security findings.
14. Performance results.
15. Deployment status.
16. Known issues.
17. Remaining risks.
18. Production readiness assessment.

Report actual test counts and results.

Do not invent test counts or claim tests passed without execution evidence.

Use these final statuses:

- COMPLETE AND VERIFIED
- IMPLEMENTED BUT NOT FULLY VERIFIED
- PARTIALLY IMPLEMENTED
- NOT IMPLEMENTED
- BLOCKED

If the environment does not permit a required test or deployment, report that limitation explicitly.

## 22. FINAL INSTRUCTION

Start by auditing the repository.

Then implement the HRMS systematically.

Do not stop after planning.

Do not stop after creating the database.

Do not stop after creating the frontend.

Do not stop after implementing CRUD endpoints.

Do not stop after making the application visually attractive.

Continue through integration, testing, debugging, security verification, and documentation.

Your goal is a complete, functional, maintainable, secure, and deployable HR Management System.

Quality and verified functionality are more important than the number of files or amount of generated code.

BEGIN WITH THE REPOSITORY AUDIT, THEN EXECUTE THE DEVELOPMENT PLAN.
