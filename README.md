# Full HR Management System (HRMS)

A multi-tenant Human Resource Management System built as a modular monolith with
a Next.js App Router frontend and a NestJS REST API.

## Current Status

**Design and architecture phase — no application code yet.**

- The repository was empty at audit time (zero commits, zero files).
- The master prompt and final QA audit brief have been received and preserved.
- The complete SRS has **not** been received; SRS-specific requirements are
  marked `BLOCKED` rather than assumed.
- Architecture, database design, traceability baseline, and implementation plan
  are ready for owner review.
- Implementation will not begin until the architecture is approved (and the SRS
  is supplied, or the master prompt is explicitly authorized as the sole
  requirements baseline).

## Documentation

| Document | Description |
|---|---|
| `docs/PROJECT_AUDIT.md` | Repository audit, current state, gaps, risks, recommended order |
| `docs/MASTER_PROMPT.md` | Preserved master prompt / build brief |
| `docs/QA_AUDIT_PROMPT.md` | Preserved final QA and release audit brief |
| `docs/SRS.md` | SRS placeholder — authoritative SRS not yet supplied |
| `docs/ARCHITECTURE.md` | System architecture, module map, security, API, testing, deployment |
| `docs/DATABASE_DESIGN.md` | Full data model, constraints, RLS, migrations, retention |
| `docs/REQUIREMENTS_TRACEABILITY.md` | Requirement-to-implementation matrix and E2E checklist |
| `docs/IMPLEMENTATION_PLAN.md` | Prioritized phased implementation and release plan |
| `docs/DEVELOPMENT_LOG.md` | Chronological decisions and progress |

Future implementation-phase documents (not started): `API_DOCUMENTATION.md`,
`SECURITY.md`, `TESTING.md`, `DEPLOYMENT.md`, `KNOWN_ISSUES.md`,
`FINAL_QA_REPORT.md`, `FINAL_COMPLETION_REPORT.md`.

## Planned Technology Stack

- **Web:** Next.js App Router, React, TypeScript, Tailwind CSS, shadcn/ui,
  TanStack Query, TanStack Table, React Hook Form, Zod, Recharts, date-fns.
- **API:** NestJS, TypeScript, REST, Prisma ORM, PostgreSQL, Redis, BullMQ,
  Swagger/OpenAPI, Argon2id.
- **Infrastructure:** Docker, Docker Compose, GitHub Actions, S3-compatible
  storage, Caddy, environment-based configuration.

## Planned Repository Structure

```text
apps/
  api/      NestJS API and worker entrypoints, Prisma schema/migrations
  web/      Next.js App Router frontend and Playwright E2E
packages/
  contracts/  Shared Zod schemas, enums, permission catalog
  config/     Shared TypeScript/ESLint configuration
infra/        Dockerfiles, Caddy config, operational scripts
docs/         Project documentation
```

## Next Steps

1. Owner reviews and approves `docs/ARCHITECTURE.md`.
2. Owner supplies the complete SRS (or explicitly authorizes the master prompt
   as the requirements baseline).
3. Implementation proceeds through the phases in
   `docs/IMPLEMENTATION_PLAN.md`, starting with Phase 0 foundations.
4. Each phase updates traceability, tests, documentation, and evidence.

No secrets or production credentials belong in this repository. Use
`.env.example` placeholders once the application scaffold exists.
