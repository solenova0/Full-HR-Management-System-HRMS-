import { Injectable, Logger, OnApplicationBootstrap } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { Prisma } from "@prisma/client";
import { CronJob } from "cron";
import { SchedulerRegistry } from "@nestjs/schedule";
import { AuditService } from "../../common/audit.service";
import {
  computeAccrualTopUp,
  computeExpirableCarryOver,
  computeGrant,
  computeInitialBalance,
  selectLeavePolicy,
  toNumber,
  yearBounds,
} from "../../common/leave-balance.calculator";
import { TenantPrismaService } from "../../common/prisma/tenant-prisma.service";
import { PrismaService } from "../../common/prisma/prisma.service";
import { StorageService } from "../../common/storage/storage.service";
import { localDateDaysAgo, safeTimeZone } from "../../common/timezone";
import { addDays, formatDateOnly, round2 } from "../../common/utils";
import { NotificationsService } from "../notifications/notifications.service";

interface TenantRow {
  id: string;
  timezone: string;
}

interface TenantJobOutcome {
  examined?: number;
  changed?: number;
}

export interface ScheduledJobSummary {
  job: string;
  tenants: number;
  processedTenants: number;
  skippedLocks: number;
  failedTenants: number;
  examined: number;
  changed: number;
  durationMs: number;
}

interface ScheduleDayRow {
  scheduleId: string;
  dayOfWeek: number;
  isWorkingDay: boolean;
  startTime: string;
  endTime: string;
  breakMinutes: number;
}

interface HolidayRow {
  locationId: string | null;
  date: Date;
  recurring: boolean;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function minutesOfDay(hhmm: string): number {
  const [h, m] = hhmm.split(":").map((part) => Number(part));
  return (h ?? 0) * 60 + (m ?? 0);
}

function matchesHolidayDate(holiday: HolidayRow, target: Date): boolean {
  const sameMonthDay =
    holiday.date.getUTCMonth() === target.getUTCMonth() && holiday.date.getUTCDate() === target.getUTCDate();
  if (holiday.recurring) return sameMonthDay;
  return sameMonthDay && holiday.date.getUTCFullYear() === target.getUTCFullYear();
}

function extractRetentionDays(features: Prisma.JsonValue | null | undefined): number | null {
  if (!features || typeof features !== "object" || Array.isArray(features)) return null;
  const raw = (features as Record<string, unknown>).documentRetentionDays;
  if (raw === undefined || raw === null || raw === "") return null;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return Math.floor(parsed);
}

@Injectable()
export class ScheduledJobsService implements OnApplicationBootstrap {
  private readonly logger = new Logger(ScheduledJobsService.name);

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly tenantPrisma: TenantPrismaService,
    private readonly notifications: NotificationsService,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
    private readonly schedulerRegistry: SchedulerRegistry,
  ) {}

  onApplicationBootstrap(): void {
    const enabled = this.readBoolean("SCHEDULED_JOBS_ENABLED", false);
    const timezone = this.config.get<string>("SCHEDULED_JOBS_TIMEZONE") ?? "UTC";

    if (enabled) {
      this.registerCron(
        "leave-accrual",
        this.config.get<string>("LEAVE_ACCRUAL_CRON") ?? "0 15 0 1 * *",
        timezone,
        () => this.runLeaveAccrual(),
      );
      this.registerCron(
        "carryover-expiry",
        this.config.get<string>("CARRYOVER_EXPIRY_CRON") ?? "0 30 0 * * *",
        timezone,
        () => this.runCarryoverExpiry(),
      );
      this.registerCron(
        "absence-detection",
        this.config.get<string>("ABSENCE_DETECTION_CRON") ?? "0 0 1 * * *",
        timezone,
        () => this.runAbsenceDetection(),
      );
      this.registerCron(
        "document-retention",
        this.config.get<string>("DOCUMENT_RETENTION_CRON") ?? "0 0 2 * * *",
        timezone,
        () => this.runDocumentRetention(),
      );
    } else {
      this.logger.log("Scheduled jobs disabled (SCHEDULED_JOBS_ENABLED is not true)");
    }

    if (this.readBoolean("SCHEDULED_JOBS_RUN_ON_BOOT", false)) {
      void this.runAllOnce();
    }
  }

  private registerCron(name: string, expression: string, timezone: string, run: () => Promise<ScheduledJobSummary>): void {
    try {
      const job = new CronJob(
        expression,
        () => {
          void this.executeJob(name, run);
        },
        null,
        true,
        timezone,
      );
      this.schedulerRegistry.addCronJob(name, job);
      this.logger.log(`Registered scheduled job ${name} cron="${expression}" timezone=${timezone}`);
    } catch (error: unknown) {
      this.logger.error(`Failed to register scheduled job ${name}: ${errorMessage(error)}`);
    }
  }

  private async executeJob(name: string, run: () => Promise<ScheduledJobSummary>): Promise<ScheduledJobSummary | null> {
    try {
      const summary = await run();
      this.logger.log(
        `${name} finished tenants=${summary.tenants} processed=${summary.processedTenants} skippedLocks=${summary.skippedLocks} failed=${summary.failedTenants} examined=${summary.examined} changed=${summary.changed} durationMs=${summary.durationMs}`,
      );
      return summary;
    } catch (error: unknown) {
      this.logger.error(`Scheduled job ${name} failed: ${errorMessage(error)}`);
      return null;
    }
  }

  async runAllOnce(): Promise<void> {
    await this.executeJob("leave-accrual", () => this.runLeaveAccrual());
    await this.executeJob("carryover-expiry", () => this.runCarryoverExpiry());
    await this.executeJob("absence-detection", () => this.runAbsenceDetection());
    await this.executeJob("document-retention", () => this.runDocumentRetention());
  }

  private readBoolean(key: string, fallback: boolean): boolean {
    const raw = this.config.get<string>(key);
    if (raw === undefined || raw === null || raw === "") return fallback;
    return ["true", "1", "yes", "on"].includes(raw.trim().toLowerCase());
  }

  private readNonNegativeInt(key: string, fallback: number): number {
    const raw = this.config.get<string>(key);
    if (raw === undefined || raw === null || raw === "") return fallback;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed < 0) return fallback;
    return Math.floor(parsed);
  }

  private async tryLock(tx: Prisma.TransactionClient, lockKey: string): Promise<boolean> {
    const rows = await tx.$queryRaw<Array<{ locked: boolean }>>`
      SELECT pg_try_advisory_xact_lock(hashtextextended(${lockKey}, 0)) AS locked
    `;
    return Boolean(rows[0]?.locked);
  }

  private async runForTenants(
    jobName: string,
    handler: (tx: Prisma.TransactionClient, tenant: TenantRow) => Promise<TenantJobOutcome>,
  ): Promise<ScheduledJobSummary> {
    const startedAt = Date.now();
    const tenants = await this.prisma.tenant.findMany({
      where: { deletedAt: null },
      select: { id: true, timezone: true },
      orderBy: { createdAt: "asc" },
    });
    const summary: ScheduledJobSummary = {
      job: jobName,
      tenants: tenants.length,
      processedTenants: 0,
      skippedLocks: 0,
      failedTenants: 0,
      examined: 0,
      changed: 0,
      durationMs: 0,
    };

    for (const tenant of tenants) {
      try {
        let locked = false;
        const outcome = await this.tenantPrisma.run(tenant.id, async (tx) => {
          locked = await this.tryLock(tx, `scheduled:${jobName}:${tenant.id}`);
          if (!locked) return null;
          return handler(tx, tenant);
        });
        if (!locked) {
          summary.skippedLocks += 1;
          continue;
        }
        summary.processedTenants += 1;
        if (outcome) {
          summary.examined += outcome.examined ?? 0;
          summary.changed += outcome.changed ?? 0;
        }
      } catch (error: unknown) {
        summary.failedTenants += 1;
        this.logger.error(`Scheduled job ${jobName} failed for tenant ${tenant.id}: ${errorMessage(error)}`);
      }
    }

    summary.durationMs = Date.now() - startedAt;
    return summary;
  }

  async runLeaveAccrual(now: Date = new Date()): Promise<ScheduledJobSummary> {
    const year = now.getUTCFullYear();
    const { start, end } = yearBounds(year);
    const entryDate = new Date(Date.UTC(year, now.getUTCMonth(), now.getUTCDate()));

    return this.runForTenants("leave-accrual", async (tx, tenant) => {
      const policies = await tx.leavePolicy.findMany({
        where: {
          tenantId: tenant.id,
          effectiveFrom: { lte: end },
          OR: [{ effectiveTo: null }, { effectiveTo: { gte: start } }],
        },
        orderBy: { effectiveFrom: "desc" },
      });
      if (policies.length === 0) return { examined: 0, changed: 0 };

      const policiesByType = new Map<string, typeof policies>();
      for (const policy of policies) {
        const existing = policiesByType.get(policy.leaveTypeId);
        if (existing) existing.push(policy);
        else policiesByType.set(policy.leaveTypeId, [policy]);
      }

      const employees = await tx.employee.findMany({
        where: { tenantId: tenant.id, deletedAt: null, status: { notIn: ["DRAFT", "TERMINATED"] } },
        select: { id: true, locationId: true, employmentType: true },
      });

      let examined = 0;
      let changed = 0;
      for (const employee of employees) {
        for (const [leaveTypeId, typePolicies] of policiesByType) {
          const policy = selectLeavePolicy(typePolicies, employee, year);
          if (!policy) continue;
          examined += 1;

          const existing = await tx.leaveBalance.findUnique({
            where: {
              tenantId_employeeId_leaveTypeId_year: { tenantId: tenant.id, employeeId: employee.id, leaveTypeId, year },
            },
          });
          if (existing) {
            const delta = computeAccrualTopUp(existing, policy, year, now);
            if (delta <= 0) continue;
            const target = computeGrant(policy, year, now).accruedDays;
            const updated = await tx.leaveBalance.updateMany({
              where: { id: existing.id, tenantId: tenant.id, accruedDays: existing.accruedDays },
              data: { accruedDays: target.toFixed(2) },
            });
            if (updated.count === 0) continue;
            await tx.leaveLedger.create({
              data: {
                tenantId: tenant.id,
                employeeId: employee.id,
                leaveTypeId,
                date: entryDate,
                deltaDays: delta.toFixed(2),
                entryType: "ACCRUAL",
                referenceType: "scheduled_accrual",
                note: `Scheduled accrual for ${year}`,
              },
            });
            changed += 1;
            continue;
          }

          const previous = await tx.leaveBalance.findUnique({
            where: {
              tenantId_employeeId_leaveTypeId_year: {
                tenantId: tenant.id,
                employeeId: employee.id,
                leaveTypeId,
                year: year - 1,
              },
            },
          });
          const initial = computeInitialBalance(policy, previous, year, now);
          const created = await tx.leaveBalance.createMany({
            data: [
              {
                tenantId: tenant.id,
                employeeId: employee.id,
                leaveTypeId,
                year,
                entitledDays: initial.entitledDays.toFixed(2),
                accruedDays: initial.accruedDays.toFixed(2),
                carryOverDays: initial.carryOverDays.toFixed(2),
              },
            ],
            skipDuplicates: true,
          });
          if (created.count === 0) continue;
          changed += 1;
          if (initial.accruedDays > 0) {
            await tx.leaveLedger.create({
              data: {
                tenantId: tenant.id,
                employeeId: employee.id,
                leaveTypeId,
                date: entryDate,
                deltaDays: initial.accruedDays.toFixed(2),
                entryType: "ACCRUAL",
                referenceType: "scheduled_accrual",
                note: `Scheduled initial accrual for ${year}`,
              },
            });
          }
          if (initial.carryOverDays > 0) {
            await tx.leaveLedger.create({
              data: {
                tenantId: tenant.id,
                employeeId: employee.id,
                leaveTypeId,
                date: entryDate,
                deltaDays: initial.carryOverDays.toFixed(2),
                entryType: "CARRY_OVER",
                referenceType: "scheduled_carry_over",
                note: `Scheduled carry-over from ${year - 1}`,
              },
            });
          }
        }
      }
      return { examined, changed };
    });
  }

  async runCarryoverExpiry(now: Date = new Date()): Promise<ScheduledJobSummary> {
    const year = now.getUTCFullYear();
    const { start, end } = yearBounds(year);
    const entryDate = new Date(Date.UTC(year, now.getUTCMonth(), now.getUTCDate()));

    return this.runForTenants("carryover-expiry", async (tx, tenant) => {
      const balances = await tx.leaveBalance.findMany({
        where: { tenantId: tenant.id, year, carryOverDays: { gt: 0 } },
        select: {
          id: true,
          employeeId: true,
          leaveTypeId: true,
          entitledDays: true,
          accruedDays: true,
          carryOverDays: true,
          adjustmentDays: true,
          usedDays: true,
          pendingDays: true,
        },
      });
      if (balances.length === 0) return { examined: 0, changed: 0 };

      const policies = await tx.leavePolicy.findMany({
        where: {
          tenantId: tenant.id,
          effectiveFrom: { lte: end },
          OR: [{ effectiveTo: null }, { effectiveTo: { gte: start } }],
        },
        orderBy: { effectiveFrom: "desc" },
      });
      if (policies.length === 0) return { examined: balances.length, changed: 0 };
      const policiesByType = new Map<string, typeof policies>();
      for (const policy of policies) {
        const existing = policiesByType.get(policy.leaveTypeId);
        if (existing) existing.push(policy);
        else policiesByType.set(policy.leaveTypeId, [policy]);
      }

      const employeeIds = [...new Set(balances.map((balance) => balance.employeeId))];
      const employees = await tx.employee.findMany({
        where: { tenantId: tenant.id, id: { in: employeeIds } },
        select: { id: true, locationId: true, employmentType: true },
      });
      const employeeById = new Map(employees.map((employee) => [employee.id, employee]));

      let changed = 0;
      for (const balance of balances) {
        const employee = employeeById.get(balance.employeeId);
        if (!employee) continue;
        const typePolicies = policiesByType.get(balance.leaveTypeId);
        if (!typePolicies) continue;
        const policy = selectLeavePolicy(typePolicies, employee, year);
        if (!policy) continue;
        const expirable = computeExpirableCarryOver(balance, policy, year, now);
        if (expirable <= 0) continue;
        const remaining = round2(Math.max(0, toNumber(balance.carryOverDays) - expirable));
        const updated = await tx.leaveBalance.updateMany({
          where: { id: balance.id, tenantId: tenant.id, carryOverDays: balance.carryOverDays },
          data: { carryOverDays: remaining.toFixed(2) },
        });
        if (updated.count === 0) continue;
        await tx.leaveLedger.create({
          data: {
            tenantId: tenant.id,
            employeeId: balance.employeeId,
            leaveTypeId: balance.leaveTypeId,
            date: entryDate,
            deltaDays: (-expirable).toFixed(2),
            entryType: "EXPIRY",
            referenceType: "scheduled_carryover_expiry",
            note: `Carry-over expired for ${year}`,
          },
        });
        changed += 1;
      }
      return { examined: balances.length, changed };
    });
  }

  async runAbsenceDetection(now: Date = new Date()): Promise<ScheduledJobSummary> {
    const lookbackDays = Math.max(1, this.readNonNegativeInt("ABSENCE_LOOKBACK_DAYS", 1));
    return this.runForTenants("absence-detection", async (tx, tenant) => {
      const timezone = safeTimeZone(tenant.timezone);
      let examined = 0;
      let changed = 0;
      for (let daysAgo = lookbackDays; daysAgo >= 1; daysAgo -= 1) {
        const result = await this.detectAbsencesForDay(tx, tenant.id, timezone, now, daysAgo);
        examined += result.examined;
        changed += result.changed;
      }
      return { examined, changed };
    });
  }

  private async detectAbsencesForDay(
    tx: Prisma.TransactionClient,
    tenantId: string,
    timezone: string,
    now: Date,
    daysAgo: number,
  ): Promise<{ examined: number; changed: number }> {
    const targetDate = localDateDaysAgo(now, timezone, daysAgo);
    const employees = await tx.employee.findMany({
      where: {
        tenantId,
        deletedAt: null,
        status: { notIn: ["DRAFT", "TERMINATED"] },
        workScheduleId: { not: null },
      },
      select: {
        id: true,
        workScheduleId: true,
        locationId: true,
        userId: true,
        managerEmployeeId: true,
        firstName: true,
        lastName: true,
      },
    });
    if (employees.length === 0) return { examined: 0, changed: 0 };

    const employeeById = new Map(employees.map((employee) => [employee.id, employee]));
    const employeeIds = employees.map((employee) => employee.id);
    const scheduleIds = [...new Set(employees.map((employee) => employee.workScheduleId).filter((id): id is string => Boolean(id)))];

    const [scheduleDays, holidays, approvedLeave, summaries, sessions] = await Promise.all([
      tx.workScheduleDay.findMany({
        where: { tenantId, scheduleId: { in: scheduleIds } },
        select: { scheduleId: true, dayOfWeek: true, isWorkingDay: true, startTime: true, endTime: true, breakMinutes: true },
      }),
      tx.holiday.findMany({
        where: { tenantId, OR: [{ date: targetDate }, { recurring: true }] },
        select: { locationId: true, date: true, recurring: true },
      }),
      tx.leaveRequest.findMany({
        where: { tenantId, status: "APPROVED", startDate: { lte: targetDate }, endDate: { gte: targetDate } },
        select: { employeeId: true },
      }),
      tx.attendanceDailySummary.findMany({
        where: { tenantId, date: targetDate, employeeId: { in: employeeIds } },
        select: { employeeId: true },
      }),
      tx.attendanceSession.findMany({
        where: { tenantId, checkInAt: { gte: targetDate, lt: addDays(targetDate, 1) } },
        select: { employeeId: true },
      }),
    ]);

    const scheduleDayByKey = new Map<string, ScheduleDayRow>(
      scheduleDays.map((day) => [`${day.scheduleId}:${day.dayOfWeek}`, day]),
    );
    const onLeave = new Set(approvedLeave.map((request) => request.employeeId));
    const alreadySummarized = new Set(summaries.map((summary) => summary.employeeId));
    const hasSession = new Set(sessions.map((session) => session.employeeId));
    const targetDateLabel = formatDateOnly(targetDate);

    let examined = 0;
    let changed = 0;
    for (const employee of employees) {
      if (onLeave.has(employee.id) || alreadySummarized.has(employee.id) || hasSession.has(employee.id)) continue;
      if (!employee.workScheduleId) continue;
      const scheduleDay = scheduleDayByKey.get(`${employee.workScheduleId}:${targetDate.getUTCDay()}`);
      if (!scheduleDay || !scheduleDay.isWorkingDay) continue;
      const holiday = holidays.some((row) => {
        if (row.locationId && row.locationId !== employee.locationId) return false;
        return matchesHolidayDate(row, targetDate);
      });
      if (holiday) continue;

      examined += 1;
      const scheduledMinutes = Math.max(
        0,
        minutesOfDay(scheduleDay.endTime) - minutesOfDay(scheduleDay.startTime) - scheduleDay.breakMinutes,
      );
      const created = await tx.attendanceDailySummary.createMany({
        data: [
          {
            tenantId,
            employeeId: employee.id,
            date: targetDate,
            scheduledMinutes,
            workedMinutes: 0,
            overtimeMinutes: 0,
            status: "ABSENT",
          },
        ],
        skipDuplicates: true,
      });
      if (created.count === 0) continue;
      changed += 1;

      if (employee.userId) {
        await this.notifications.deliver(tx, {
          tenantId,
          userId: employee.userId,
          category: "ATTENDANCE",
          title: "Absence recorded",
          body: `No attendance was recorded for ${targetDateLabel}.`,
          link: "/attendance",
        });
      }
      if (employee.managerEmployeeId) {
        const manager = employeeById.get(employee.managerEmployeeId);
        if (manager?.userId && manager.userId !== employee.userId) {
          await this.notifications.deliver(tx, {
            tenantId,
            userId: manager.userId,
            category: "ATTENDANCE",
            title: "Team absence recorded",
            body: `${employee.firstName} ${employee.lastName} was marked absent for ${targetDateLabel}.`,
            link: "/attendance",
          });
        }
      }
    }
    return { examined, changed };
  }

  async runDocumentRetention(now: Date = new Date()): Promise<ScheduledJobSummary> {
    const globalRetentionDays = this.readNonNegativeInt("DOCUMENT_RETENTION_DAYS", 0);
    return this.runForTenants("document-retention", async (tx, tenant) => {
      const settings = await tx.tenantSettings.findUnique({
        where: { tenantId: tenant.id },
        select: { features: true },
      });
      const tenantRetentionDays = extractRetentionDays(settings?.features);
      const retentionDays = tenantRetentionDays ?? globalRetentionDays;
      if (retentionDays <= 0) return { examined: 0, changed: 0 };

      const cutoff = addDays(now, -retentionDays);
      const documents = await tx.document.findMany({
        where: { tenantId: tenant.id, deletedAt: { not: null, lt: cutoff } },
        select: { id: true, storageKey: true },
      });
      if (documents.length === 0) return { examined: 0, changed: 0 };

      let purged = 0;
      const purgedIds: string[] = [];
      for (const document of documents) {
        try {
          await this.storage.delete(document.storageKey);
        } catch (error: unknown) {
          this.logger.warn(
            `Document retention skipped document ${document.id} in tenant ${tenant.id}: ${errorMessage(error)}`,
          );
          continue;
        }
        await tx.documentAccessLog.deleteMany({ where: { tenantId: tenant.id, documentId: document.id } });
        const deleted = await tx.document.deleteMany({ where: { tenantId: tenant.id, id: document.id } });
        if (deleted.count > 0) {
          purged += 1;
          purgedIds.push(document.id);
        }
      }
      if (purged > 0) {
        await this.audit.record(tx, {
          tenantId: tenant.id,
          action: "documents.retention_purged",
          entityType: "DocumentRetention",
          entityId: null,
          after: { retentionDays, purgedCount: purged, documentIds: purgedIds },
        });
      }
      return { examined: documents.length, changed: purged };
    });
  }
}
