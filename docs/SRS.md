# Software Requirements Specification (SRS)

**Status: NOT PROVIDED**

The master prompt identifies an "accompanying Software Requirements
Specification (SRS)" as the authoritative product requirements document. As of
2026-12-21, that document has not been supplied in chat, committed to this
repository, or found in the local workspace.

## What is needed

Please provide the complete SRS, including:

1. **Functional requirements** with unique IDs and priorities (P0/P1/P2).
2. **User roles and personas** (administrator, HR, manager, recruiter, employee,
   payroll officer, etc.).
3. **Business rules and workflows** for each module:
   - Employee lifecycle, transfers, promotions, termination.
   - Attendance, schedules, overtime, absence, adjustments, timezone rules.
   - Leave types, accrual, carryover, approval chains, cancellation, holidays.
   - Payroll components, tax jurisdiction and brackets, pension rules, overtime
     rates, proration, rounding, cutoff, approval, finalization, payslips.
   - Recruitment stages, interview workflows, offers, hiring conversion.
   - Onboarding/offboarding task templates and ownership.
   - Performance cycles, goals, review types, ratings.
   - Training courses, sessions, enrollment, certificates.
   - Documents categories, retention, visibility, size limits.
   - Notifications channels, templates, preferences.
   - Reports and analytics requirements.
   - Settings, subscriptions, plan limits.
4. **Non-functional requirements**: performance targets, availability, capacity,
   retention, privacy, compliance, accessibility, localization, audit.
5. **Acceptance criteria** for each requirement.
6. **Out-of-scope declarations** and assumptions.
7. **Any UI/UX references**, branding, or design system constraints.

## Interim baseline

Until the SRS is supplied, the design documents use requirements derived from
`docs/MASTER_PROMPT.md` and assign `MP-*` IDs. They are marked provisional.
`docs/REQUIREMENTS_TRACEABILITY.md` contains a `BLOCKED` row for SRS import and
mapping. SRS-specific rules must not be invented or silently assumed during
implementation.

## How to supply it

Paste the SRS into chat, add it to the repository at `docs/SRS.md`, or provide a
file path. Once received, this placeholder will be replaced with the complete
document and every requirement will be mapped in
`docs/REQUIREMENTS_TRACEABILITY.md`.
