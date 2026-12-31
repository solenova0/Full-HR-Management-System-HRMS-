# Known Issues and Limitations

**Updated:** 2026-12-31
**Severity scale:** Critical, High, Medium, Low, Informational

No open Critical or High severity application defects were found in the
2026-12-26 QA pass. The items below are limitations or medium/low risks that a
production owner should address. See `FINAL_QA_REPORT.md` for evidence and
`REQUIREMENTS_TRACEABILITY.md` for the requirement-level status.

| ID | Severity | Area | Issue | Impact / workaround | Status |
|---|---|---|---|---|---|
| KI-001 | Medium | Requirements | The authoritative SRS was never supplied; implementation follows `docs/MASTER_PROMPT.md`, `QA_AUDIT_PROMPT.md`, and the architecture/database design documents. | SRS-specific business rules (exact tax/leave/accrual policies, acceptance criteria) cannot be verified. Obtain and map the SRS before final acceptance. | Open (external dependency) |
| KI-002 | Medium | Background jobs / operations | Worker scheduled jobs cover leave accrual, carryover expiry, absence detection, and opt-in document retention cleanup via `@nestjs/schedule` with per-tenant advisory locks. Automated backup verification is implemented: `verify-backup.sh` checks checksum/archive, restores into a scratch DB, validates migrations/core tables/forced RLS/optional tenant count, and drops the scratch DB; `.github/workflows/backup-verify.yml` runs a seeded backup-and-restore drill daily and on manual dispatch. | Residual notes: CI drill runs against an ephemeral PostgreSQL 17 service with demo data, not real production volume or off-host object/document backups; monitor scheduled workflow failures and keep off-host backups. | Resolved |
| KI-003 | Medium | File uploads | Malware scanning and quarantine are implemented: uploads are scanned synchronously using built-in heuristics (EICAR, ELF/PE/Mach-O headers, PDF active/embedded content, OOXML macros) or an optional ClamAV INSTREAM daemon; infected files are stored under a `quarantine/` prefix, marked `QUARANTINED`/`INFECTED`, audited (`document.quarantined`), and blocked from download; scanner failures fail closed by default. | Residual notes: built-in heuristics are not a full antivirus engine; use `MALWARE_SCANNER=clamav` for untrusted deployments. Scanning is inline at upload time (bounded timeout) and existing stored files are not asynchronously rescanned; quarantine is storage-side, not OS-level isolation. | Resolved |
| KI-004 | Medium | Testing | Automated integration, authorization-matrix, tenant-isolation, concurrency, failure-injection, and load tests are not committed as CI suites; coverage thresholds are not enforced. Manual QA flows plus 117 unit tests (API 102, web 15) passed 2026-12-31 and 7 Playwright tests passed 2026-12-29 (one MFA challenge spec added 2026-12-31, not yet run). | Regressions in untested paths may escape. Expand Jest/Supertest integration suites and Playwright workflows (22 required E2E workflows not fully automated). | Open |
| KI-005 | Medium | Production hardening | Nonce-based CSP and security headers are applied by the Next.js proxy (`apps/web/src/proxy.ts`), with Caddy adding Permissions-Policy and HTTPS-only HSTS; Helmet protects API responses. Login enforces `emailVerifiedAt`, tracks per-account failed attempts with configurable lockout, and exposes resend verification. Optional TOTP MFA is implemented (encrypted secrets, replay protection, hashed one-time recovery codes, challenge login, enrollment/disable/regenerate APIs, settings UI, audits). | Residual notes: CSP uses `style-src 'unsafe-inline'` for inline component styles; custom proxy/CDN configurations must preserve the nonce header; MFA is per-user optional, not tenant-policy enforced, and `ENCRYPTION_KEY` rotation invalidates existing TOTP enrollments. | Resolved |
| KI-006 | Medium | Monitoring | Token-protected Prometheus `GET /metrics` is implemented (HTTP counters/histograms, DB/Redis gauges, Node defaults) and disabled by default; no bundled Prometheus/Grafana/alerting stack or shipped structured log pipeline. | Configure an external scrapers/alerts and log shipping in production; see `DEPLOYMENT.md`. | Open (narrowed) |
| KI-007 | Medium | Dependencies (dev/build) | `pnpm audit` reports 8 moderate advisories in dev/build transitive dependencies (glob/minimatch chains via Nest CLI/Jest); production audit (`--prod --audit-level high`) is clean after `pnpm.overrides` for `deepmerge-ts`, `effect`, and `parse5`. | Mostly development tooling exposure. Track upstream updates; upgrade when compatible. | Open (medium) |
| KI-008 | Low | Payroll | Payslips are available as JSON API records; there is no PDF generation/download endpoint. Payslip scope is self/team/tenant-controlled. | Integrate PDF renderer if printable payslips required. | Open |
| KI-009 | Low | Reports | Report exports support JSON/CSV only; XLSX/PDF export formats are not implemented. Run/export is synchronous through the request path for the included report types. | Use CSV/JSON or extend exporter. | Open |
| KI-010 | Low | Onboarding/offboarding | Automatic onboarding instance creation is integrated with recruitment offer hiring, but direct `POST /employees` creation does not auto-create an onboarding instance. Offboarding supports checklist tasks, exit interviews, clearance completion, and manual final-settlement payroll adjustments linked via `payroll_adjustments.offboardingId`; automatic statutory final-settlement calculation (e.g., leave encashment/gratuity formulas) is not modeled. | Create onboarding instance manually; use the offboarding Final settlement section to add/remove linked payroll adjustments; calculate statutory entitlements outside the system until SRS formulas are supplied. | Open |
| KI-011 | Low | Subscriptions | Plan seat/employee limits are now enforced at employee creation, recruitment offer hire, invitation, and invitation acceptance boundaries. Latest subscription row is locked `FOR UPDATE`; limits are skipped when no subscription exists. | Resolved in the 2026-12-27 hardening pass; unit and live 409 enforcement checks passed. | Resolved |
| KI-012 | Low | Frontend | Module pages cover CRUD/list flows, but role-aware UI polish, accessibility audit (axe), and UI tests for every workflow are incomplete; no committed component tests for all feature pages. | Manual accessibility/role review recommended; extend Vitest/RTL and axe tests. | Open |
| KI-013 | Low | Seed/local data | Demo seed uses a shared demo password (`DemoPass123!`) and local credentials; `prisma/seed.ts` refuses production unless `ALLOW_PRODUCTION_SEED=true`. | Never enable production seed or reuse demo credentials in real deployments. | Mitigated by guard |
| KI-014 | Low | Infrastructure | Compose uses floating major/latest tags for MinIO/Mailpit/Caddy base images and local default passwords. API and web image builds succeeded locally; full Compose stack was not launched. Pin digests in production and supply secrets. | Pull reproducibility/supply-chain risk; pin image digests and scan images. | Open |
| KI-015 | Informational | DevOps | Migration job and containers were validated via Compose config and local production builds; API and web images built successfully locally; no live production/staging deployment was performed. | Deployment guide and CI cover steps; execute a staging rollout before production. | Environmental limitation |
| KI-016 | Informational | API | Some list/read endpoints rely on service-level scope checks instead of route-level permission decorators (e.g., attendance reads, employee self endpoints, leave balances/policies). QA confirmed employee/manager restrictions on tested paths. | Keep service checks under review when adding fields/endpoints. | Open (informational) |

## Historical local-env notes

- Local development uses ports `55432` (PostgreSQL), `56379` (Redis), `4000`
  (API), `3000` (web), and E2E web on `3217` if 3000 is occupied.
- The QA pass created additional freshly registered tenants in the local
  development database; they are test artifacts and not part of the seed.
- Worker process must be run (`pnpm --filter @hrms/api start:worker` or Compose
  `worker` service) to process queued outbox/email jobs and scheduled jobs;
  payroll calculation is performed synchronously inside the API transaction. An
  8s worker smoke in the 2026-12-26 pass booted and processed backlog
  outbox/email jobs via log transport; the 2026-12-27 pass ran scheduled jobs
  once-on-boot across 38 local tenants with 0 failures.
- The 2026-12-27 hardening pass created a throwaway QA tenant
  (`qa-limit-my66mnx6`) for live plan-limit checks; its temporary plan was
  removed and its subscription restored.
- Scheduled jobs are idempotent and guarded by per-tenant advisory locks
  (`pg_try_advisory_xact_lock`). The local 2026-12-27 run initialized 254 leave
  balances on first execution and reported 0 changes on immediate repeat.
- The 2026-12-28 OFF-003 E2E/live checks created a local payroll period/run for
  `2099-12` (draft after cleanup) and left the demo offboarding instance's
  adjustment cleaned up after verification; these are local QA artifacts.
