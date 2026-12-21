# HRMS FINAL QUALITY ASSURANCE AND RELEASE AUDIT

> Preserved reference copy of the final QA and release audit brief supplied on
> 2026-12-21. It is executed after the release implementation is complete and is
> also used as a continuous QA checklist at phase gates.

Act as an independent senior QA engineer, security auditor, and software architect.

Your task is to audit the entire existing HRMS application against its SRS.

Do not assume that previously implemented features work.

Independently verify the complete application.

## Phase 1: Complete inventory

Inspect every:
- Frontend route.
- Page.
- Component.
- Form.
- Button.
- API endpoint.
- Database table.
- Relationship.
- Permission.
- Background job.
- Integration.

Create an inventory of implemented functionality.

## Phase 2: Functional verification

Execute every business workflow using real database records.

Verify that the frontend, API, database, and background jobs work together.

Check that all actions persist correctly.

Check that data displayed in dashboards comes from actual data sources.

## Phase 3: Negative testing

Attempt unauthorized operations.

Submit invalid data.

Test missing fields.

Test duplicate operations.

Test concurrent requests.

Test expired tokens.

Test cross-tenant access.

Test invalid document uploads.

Test boundary dates and monetary calculations.

## Phase 4: Automated testing

Execute all unit, integration, E2E, security, and regression tests.

Do not accept unexecuted tests as evidence.

Record:
- Command executed.
- Number of tests.
- Passed.
- Failed.
- Skipped.
- Error output.
- Resolution.

## Phase 5: Defect resolution

For each defect:

1. Reproduce it.
2. Identify its root cause.
3. Fix the underlying problem.
4. Add a regression test.
5. Re-run the affected tests.
6. Run relevant regression suites.

Do not hide failures by disabling tests or weakening assertions.

## Phase 6: Production audit

Verify:
- Production build.
- Database migrations.
- Environment configuration.
- Authentication security.
- Authorization.
- Tenant isolation.
- File storage.
- Logging.
- Monitoring.
- Backups.
- Restoration.
- Deployment configuration.

## Phase 7: Final report

Create docs/FINAL_QA_REPORT.md.

Classify all findings as:
- Critical.
- High.
- Medium.
- Low.
- Informational.

Include evidence for every important result.

The release must not be marked production-ready while critical or high-severity release-blocking issues remain.

If something cannot be tested, clearly identify the limitation.

Do not claim completion without evidence.

Start the audit now and continue fixing issues until all feasible release criteria are satisfied.
