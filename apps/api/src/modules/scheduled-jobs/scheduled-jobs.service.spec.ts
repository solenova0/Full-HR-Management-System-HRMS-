import type { ConfigService } from "@nestjs/config";
import type { SchedulerRegistry } from "@nestjs/schedule";
import type { AuditService } from "../../common/audit.service";
import type { TenantPrismaService } from "../../common/prisma/tenant-prisma.service";
import type { PrismaService } from "../../common/prisma/prisma.service";
import type { StorageService } from "../../common/storage/storage.service";
import type { NotificationsService } from "../notifications/notifications.service";
import { ScheduledJobsService } from "./scheduled-jobs.service";

interface ServiceOptions {
  config?: Record<string, string>;
  tenants?: Array<{ id: string; timezone: string }>;
  tx?: Record<string, unknown>;
  run?: (tenantId: string, fn: (tx: never) => Promise<unknown>) => Promise<unknown>;
}

function createService(options: ServiceOptions = {}) {
  const config = { get: jest.fn((key: string) => options.config?.[key]) };
  const prisma = {
    tenant: { findMany: jest.fn().mockResolvedValue(options.tenants ?? [{ id: "t1", timezone: "UTC" }]) },
  };
  const tenantPrisma = {
    run: jest.fn(async (tenantId: string, fn: (tx: never) => Promise<unknown>) => {
      if (options.run) return options.run(tenantId, fn);
      return fn(options.tx as never);
    }),
  };
  const notifications = { deliver: jest.fn().mockResolvedValue(undefined) };
  const storage = { delete: jest.fn().mockResolvedValue(undefined) };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const schedulerRegistry = { addCronJob: jest.fn() };
  const service = new ScheduledJobsService(
    config as unknown as ConfigService,
    prisma as unknown as PrismaService,
    tenantPrisma as unknown as TenantPrismaService,
    notifications as unknown as NotificationsService,
    storage as unknown as StorageService,
    audit as unknown as AuditService,
    schedulerRegistry as unknown as SchedulerRegistry,
  );
  return { service, prisma, tenantPrisma, notifications, storage, audit };
}

function leavePolicyRow() {
  return {
    id: "p1",
    tenantId: "t1",
    leaveTypeId: "lt1",
    accrualMethod: "MONTHLY_ACCRUAL",
    accrualRateDays: "1.75",
    entitlementDays: "21.00",
    maxCarryOverDays: "5.00",
    carryOverExpiryMonths: 3,
    effectiveFrom: new Date(Date.UTC(2020, 0, 1)),
    effectiveTo: null,
    locationId: null,
    employmentType: null,
  };
}

describe("ScheduledJobsService", () => {
  it("accrues monthly leave once and tops up when the month advances", async () => {
    const balances = new Map<string, Record<string, string | number>>();
    let sequence = 0;
    const ledger: Array<Record<string, unknown>> = [];
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ locked: true }]),
      leavePolicy: { findMany: jest.fn().mockResolvedValue([leavePolicyRow()]) },
      employee: {
        findMany: jest.fn().mockResolvedValue([{ id: "e1", locationId: null, employmentType: "FULL_TIME" }]),
      },
      leaveBalance: {
        findUnique: jest.fn(async ({ where }: { where: { tenantId_employeeId_leaveTypeId_year: Record<string, unknown> } }) => {
          const key = where.tenantId_employeeId_leaveTypeId_year;
          return balances.get(`${key.tenantId}:${key.employeeId}:${key.leaveTypeId}:${key.year}`) ?? null;
        }),
        createMany: jest.fn(async ({ data }: { data: Array<Record<string, string | number>> }) => {
          let count = 0;
          for (const row of data) {
            const key = `${row.tenantId}:${row.employeeId}:${row.leaveTypeId}:${row.year}`;
            if (!balances.has(key)) {
              balances.set(key, {
                id: `b${++sequence}`,
                ...row,
                adjustmentDays: "0.00",
                usedDays: "0.00",
                pendingDays: "0.00",
              });
              count += 1;
            }
          }
          return { count };
        }),
        updateMany: jest.fn(async ({ where, data }: { where: { id: string; accruedDays: string }; data: { accruedDays: string } }) => {
          const row = [...balances.values()].find((item) => item.id === where.id);
          if (!row || row.accruedDays !== where.accruedDays) return { count: 0 };
          row.accruedDays = data.accruedDays;
          return { count: 1 };
        }),
      },
      leaveLedger: {
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          ledger.push(data);
          return data;
        }),
      },
    };
    const { service } = createService({ tx });

    const first = await service.runLeaveAccrual(new Date(Date.UTC(2026, 0, 15)));
    expect(first).toMatchObject({ job: "leave-accrual", tenants: 1, processedTenants: 1, examined: 1, changed: 1 });
    expect(ledger).toHaveLength(1);
    expect(ledger[0]).toMatchObject({ deltaDays: "1.75", entryType: "ACCRUAL" });

    const repeated = await service.runLeaveAccrual(new Date(Date.UTC(2026, 0, 15)));
    expect(repeated.changed).toBe(0);
    expect(ledger).toHaveLength(1);
    expect(tx.leaveBalance.updateMany).not.toHaveBeenCalled();

    const nextMonth = await service.runLeaveAccrual(new Date(Date.UTC(2026, 2, 15)));
    expect(nextMonth.changed).toBe(1);
    expect(ledger).toHaveLength(2);
    expect(ledger[1]).toMatchObject({ deltaDays: "3.50" });
    expect(balances.get("t1:e1:lt1:2026")?.accruedDays).toBe("5.25");
  });

  it("skips a tenant when the advisory lock is held and isolates tenant failures", async () => {
    const skippedTx = {
      $queryRaw: jest.fn().mockResolvedValue([{ locked: false }]),
      leavePolicy: { findMany: jest.fn() },
    };
    const skipped = createService({ tx: skippedTx });
    const skippedSummary = await skipped.service.runLeaveAccrual(new Date(Date.UTC(2026, 0, 15)));
    expect(skippedSummary).toMatchObject({ tenants: 1, processedTenants: 0, skippedLocks: 1, changed: 0 });
    expect(skippedTx.leavePolicy.findMany).not.toHaveBeenCalled();

    const workingTx = {
      $queryRaw: jest.fn().mockResolvedValue([{ locked: true }]),
      leavePolicy: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const isolated = createService({
      tenants: [
        { id: "t1", timezone: "UTC" },
        { id: "t2", timezone: "UTC" },
      ],
      run: async (tenantId, fn) => {
        if (tenantId === "t1") throw new Error("boom");
        return fn(workingTx as never);
      },
    });
    const summary = await isolated.service.runLeaveAccrual(new Date(Date.UTC(2026, 0, 15)));
    expect(summary).toMatchObject({ tenants: 2, processedTenants: 1, failedTenants: 1, changed: 0 });
  });

  it("detects absences only for working employees without leave, holiday, summary, or session", async () => {
    const targetDate = new Date(Date.UTC(2026, 11, 26));
    const employees = [
      { id: "e1", workScheduleId: "s1", locationId: "loc1", userId: "u1", managerEmployeeId: "mgr1", firstName: "Ada", lastName: "Lovelace" },
      { id: "e2", workScheduleId: "s1", locationId: "loc1", userId: "u2", managerEmployeeId: null, firstName: "On", lastName: "Leave" },
      { id: "e3", workScheduleId: "s1", locationId: "loc2", userId: "u3", managerEmployeeId: null, firstName: "Holi", lastName: "Day" },
      { id: "e4", workScheduleId: "s1", locationId: "loc1", userId: "u4", managerEmployeeId: null, firstName: "Already", lastName: "Summarized" },
      { id: "e5", workScheduleId: "s1", locationId: "loc1", userId: "u5", managerEmployeeId: null, firstName: "Has", lastName: "Session" },
      { id: "e6", workScheduleId: "s2", locationId: "loc1", userId: "u6", managerEmployeeId: null, firstName: "Off", lastName: "Day" },
      { id: "mgr1", workScheduleId: null, locationId: "loc1", userId: "umgr", managerEmployeeId: null, firstName: "Manager", lastName: "One" },
    ];
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ locked: true }]),
      employee: { findMany: jest.fn().mockResolvedValue(employees) },
      workScheduleDay: {
        findMany: jest.fn().mockResolvedValue([
          { scheduleId: "s1", dayOfWeek: 6, isWorkingDay: true, startTime: "09:00", endTime: "17:00", breakMinutes: 60 },
          { scheduleId: "s2", dayOfWeek: 6, isWorkingDay: false, startTime: "09:00", endTime: "17:00", breakMinutes: 0 },
        ]),
      },
      holiday: { findMany: jest.fn().mockResolvedValue([{ locationId: "loc2", date: targetDate, recurring: false }]) },
      leaveRequest: { findMany: jest.fn().mockResolvedValue([{ employeeId: "e2" }]) },
      attendanceDailySummary: {
        findMany: jest.fn().mockResolvedValue([{ employeeId: "e4" }]),
        createMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      attendanceSession: { findMany: jest.fn().mockResolvedValue([{ employeeId: "e5" }]) },
    };
    const { service, notifications } = createService({
      config: { ABSENCE_LOOKBACK_DAYS: "1" },
      tx,
    });

    const summary = await service.runAbsenceDetection(new Date(Date.UTC(2026, 11, 27, 1, 0, 0)));
    expect(summary).toMatchObject({ job: "absence-detection", examined: 1, changed: 1 });
    expect(tx.attendanceDailySummary.createMany).toHaveBeenCalledTimes(1);
    const payload = tx.attendanceDailySummary.createMany.mock.calls[0][0];
    expect(payload.data[0]).toMatchObject({
      tenantId: "t1",
      employeeId: "e1",
      date: targetDate,
      scheduledMinutes: 420,
      status: "ABSENT",
    });
    expect(notifications.deliver).toHaveBeenCalledTimes(2);
    expect(notifications.deliver.mock.calls[0][1]).toMatchObject({ userId: "u1", category: "ATTENDANCE" });
    expect(notifications.deliver.mock.calls[1][1]).toMatchObject({ userId: "umgr", category: "ATTENDANCE" });
  });

  it("purges expired soft-deleted documents only when retention is configured", async () => {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ locked: true }]),
      tenantSettings: { findUnique: jest.fn().mockResolvedValue({ features: {} }) },
      document: {
        findMany: jest.fn().mockResolvedValue([{ id: "d1", storageKey: "documents/d1" }]),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      documentAccessLog: { deleteMany: jest.fn().mockResolvedValue({ count: 2 }) },
    };
    const enabled = createService({ config: { DOCUMENT_RETENTION_DAYS: "30" }, tx });
    const summary = await enabled.service.runDocumentRetention(new Date(Date.UTC(2026, 11, 27)));
    expect(summary).toMatchObject({ job: "document-retention", examined: 1, changed: 1 });
    expect(enabled.storage.delete).toHaveBeenCalledWith("documents/d1");
    expect(tx.documentAccessLog.deleteMany).toHaveBeenCalledWith({ where: { tenantId: "t1", documentId: "d1" } });
    expect(enabled.audit.record).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ tenantId: "t1", action: "documents.retention_purged" }),
    );

    const disabled = createService({ tx });
    const disabledSummary = await disabled.service.runDocumentRetention(new Date(Date.UTC(2026, 11, 27)));
    expect(disabledSummary).toMatchObject({ examined: 0, changed: 0 });
    expect(tx.document.findMany).toHaveBeenCalledTimes(1);
  });

  it("keeps documents when storage deletion fails and enforces tenant opt-out", async () => {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ locked: true }]),
      tenantSettings: { findUnique: jest.fn().mockResolvedValue({ features: { documentRetentionDays: 10 } }) },
      document: {
        findMany: jest.fn().mockResolvedValue([{ id: "d1", storageKey: "documents/d1" }]),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      documentAccessLog: { deleteMany: jest.fn() },
    };
    const failing = createService({ config: { DOCUMENT_RETENTION_DAYS: "30" }, tx });
    failing.storage.delete.mockRejectedValue(new Error("storage offline"));
    const summary = await failing.service.runDocumentRetention(new Date(Date.UTC(2026, 11, 27)));
    expect(summary).toMatchObject({ examined: 1, changed: 0 });
    expect(tx.document.deleteMany).not.toHaveBeenCalled();
    expect(failing.audit.record).not.toHaveBeenCalled();

    const optedOutTx = {
      ...tx,
      tenantSettings: { findUnique: jest.fn().mockResolvedValue({ features: { documentRetentionDays: 0 } }) },
      document: { findMany: jest.fn(), deleteMany: jest.fn() },
    };
    const optedOut = createService({ config: { DOCUMENT_RETENTION_DAYS: "30" }, tx: optedOutTx });
    const optedOutSummary = await optedOut.service.runDocumentRetention(new Date(Date.UTC(2026, 11, 27)));
    expect(optedOutSummary.changed).toBe(0);
    expect(optedOutTx.document.findMany).not.toHaveBeenCalled();
  });
});
