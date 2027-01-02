import type { AuthUser } from "../../common/decorators";
import { AttendanceService } from "./attendance.service";

const selfUser: AuthUser = {
  userId: "11111111-1111-4111-8111-111111111111",
  tenantId: "22222222-2222-4222-8222-222222222222",
  membershipId: "33333333-3333-4333-8333-333333333333",
  sessionId: "44444444-4444-4444-8444-444444444444",
  email: "employee@example.com",
  firstName: "Taylor",
  lastName: "Ng",
  roles: [],
  permissions: ["attendance:request", "attendance:read_self"],
  dataScope: "SELF",
  employeeId: "emp-1",
};

const manager: AuthUser = {
  ...selfUser,
  email: "manager@example.com",
  permissions: ["attendance:manage", "attendance:read_all"],
  dataScope: "TENANT",
  employeeId: "emp-manager",
};

const employee = {
  id: "emp-1",
  tenantId: selfUser.tenantId,
  status: "ACTIVE",
  deletedAt: null,
  workScheduleId: "schedule-1",
  managerEmployeeId: "emp-manager",
  userId: selfUser.userId,
};

const adjustment = {
  id: "adjustment-1",
  tenantId: selfUser.tenantId,
  employeeId: employee.id,
  date: new Date("2027-01-04T00:00:00.000Z"),
  requestedCheckInAt: new Date("2027-01-04T09:00:00.000Z"),
  requestedCheckOutAt: new Date("2027-01-04T17:30:00.000Z"),
  reason: "Forgot to badge out",
  status: "PENDING",
  reviewedByUserId: null,
  reviewedAt: null,
  reviewNote: null,
};

function makeHarness(options: { employee?: unknown; adjustment?: unknown } = {}) {
  const adjustmentRow = options.adjustment === undefined ? adjustment : options.adjustment;
  const tx = {
    employee: { findUnique: jest.fn().mockResolvedValue(options.employee === undefined ? employee : options.employee) },
    attendanceAdjustment: {
      create: jest.fn().mockResolvedValue(adjustment),
      findUnique: jest.fn().mockResolvedValueOnce(adjustmentRow).mockResolvedValue({ ...adjustment, status: "APPROVED" }),
      findMany: jest.fn().mockResolvedValue([adjustment]),
      count: jest.fn().mockResolvedValue(1),
      update: jest.fn().mockResolvedValue(adjustment),
    },
    workScheduleDay: {
      findUnique: jest.fn().mockResolvedValue({ isWorkingDay: true, startTime: "09:00", endTime: "17:00", breakMinutes: 60 }),
    },
    attendanceSession: { create: jest.fn().mockResolvedValue({ id: "adjusted-session" }), findMany: jest.fn(), count: jest.fn() },
    attendanceDailySummary: {
      upsert: jest.fn().mockResolvedValue({}),
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
    },
  };
  const tenantPrisma = { run: jest.fn((_tenantId: string, callback: (client: typeof tx) => unknown) => callback(tx)) };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const access = { assertVisible: jest.fn().mockResolvedValue(undefined), visibleEmployeeIds: jest.fn().mockResolvedValue([employee.id]) };
  const service = new AttendanceService(tenantPrisma as never, audit as never, access as never);
  return { service, tx, audit, access };
}

describe("AttendanceService adjustments", () => {
  it("requests an adjustment for matching times and audits it", async () => {
    const { service, tx, audit } = makeHarness();

    const result = await service.requestAdjustment(selfUser, {
      date: "2027-01-04",
      requestedCheckInAt: "2027-01-04T09:00:00.000Z",
      requestedCheckOutAt: "2027-01-04T17:30:00.000Z",
      reason: "Forgot to badge out",
    });

    expect(tx.attendanceAdjustment.create).toHaveBeenCalledWith({
      data: {
        tenantId: selfUser.tenantId,
        employeeId: employee.id,
        date: new Date("2027-01-04T00:00:00.000Z"),
        requestedCheckInAt: new Date("2027-01-04T09:00:00.000Z"),
        requestedCheckOutAt: new Date("2027-01-04T17:30:00.000Z"),
        reason: "Forgot to badge out",
      },
    });
    expect(audit.record).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ action: "attendance.adjustment_requested", entityId: adjustment.id }),
    );
    expect(result.id).toBe(adjustment.id);
  });

  it("rejects adjustment ranges and dates that do not match", async () => {
    const { service } = makeHarness();
    await expect(
      service.requestAdjustment(selfUser, {
        date: "2027-01-04",
        requestedCheckInAt: "2027-01-04T17:00:00.000Z",
        requestedCheckOutAt: "2027-01-04T09:00:00.000Z",
        reason: "Invalid",
      }),
    ).rejects.toMatchObject({ status: 400, response: { code: "INVALID_TIME_RANGE" } });

    await expect(
      service.requestAdjustment(selfUser, {
        date: "2027-01-04",
        requestedCheckInAt: "2027-01-04T09:00:00.000Z",
        requestedCheckOutAt: "2027-01-05T17:00:00.000Z",
        reason: "Crosses midnight",
      }),
    ).rejects.toMatchObject({ status: 400, response: { code: "DATE_MISMATCH" } });
  });

  it("approves an adjustment, creates an adjusted session, and refreshes the summary", async () => {
    const { service, tx, audit, access } = makeHarness();

    const result = await service.decideAdjustment(manager, adjustment.id, { decision: "APPROVED", note: "Verified" });

    expect(access.assertVisible).toHaveBeenCalledWith(tx, manager, employee.id);
    expect(tx.attendanceSession.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        tenantId: manager.tenantId,
        employeeId: employee.id,
        checkInAt: adjustment.requestedCheckInAt,
        checkOutAt: adjustment.requestedCheckOutAt,
        status: "ADJUSTED",
        source: "MANUAL",
        workedMinutes: 510,
        overtimeMinutes: 90,
        notes: "Approved adjustment: Forgot to badge out",
        createdByUserId: manager.userId,
      }),
    });
    expect(tx.attendanceDailySummary.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: { scheduledMinutes: 420, workedMinutes: 510, overtimeMinutes: 90, status: "PRESENT" },
      }),
    );
    expect(tx.attendanceAdjustment.update).toHaveBeenCalledWith({
      where: { id: adjustment.id },
      data: expect.objectContaining({ status: "APPROVED", reviewedByUserId: manager.userId, reviewNote: "Verified" }),
    });
    expect(audit.record).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ action: "attendance.adjustment_decided", before: { status: "PENDING" }, after: { status: "APPROVED", note: "Verified" } }),
    );
    expect(result).toMatchObject({ status: "APPROVED" });
  });

  it("rejects an adjustment without creating an attendance session", async () => {
    const { service, tx, audit } = makeHarness();

    await service.decideAdjustment(manager, adjustment.id, { decision: "REJECTED", note: "No evidence" });

    expect(tx.attendanceSession.create).not.toHaveBeenCalled();
    expect(tx.attendanceAdjustment.update).toHaveBeenCalledWith({
      where: { id: adjustment.id },
      data: expect.objectContaining({ status: "REJECTED", reviewNote: "No evidence" }),
    });
    expect(audit.record).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ after: { status: "REJECTED", note: "No evidence" } }),
    );
  });

  it("rejects missing, cross-tenant, and already decided adjustments", async () => {
    const missing = makeHarness({ adjustment: null });
    await expect(missing.service.decideAdjustment(manager, adjustment.id, { decision: "APPROVED" })).rejects.toMatchObject({
      status: 404,
      response: { code: "ADJUSTMENT_NOT_FOUND" },
    });

    const crossTenant = makeHarness({ adjustment: { ...adjustment, tenantId: "other-tenant" } });
    await expect(crossTenant.service.decideAdjustment(manager, adjustment.id, { decision: "APPROVED" })).rejects.toMatchObject({
      status: 404,
    });

    const decided = makeHarness({ adjustment: { ...adjustment, status: "APPROVED" } });
    await expect(decided.service.decideAdjustment(manager, adjustment.id, { decision: "REJECTED" })).rejects.toMatchObject({
      status: 409,
      response: { code: "ADJUSTMENT_ALREADY_DECIDED" },
    });
  });

  it("scopes adjustment and summary lists to the requester", async () => {
    const { service, tx, access } = makeHarness();

    const adjustments = await service.listAdjustments(selfUser, { page: 1, pageSize: 10, sortOrder: "desc" }, "PENDING");
    expect(access.visibleEmployeeIds).not.toHaveBeenCalled();
    expect(tx.attendanceAdjustment.findMany).toHaveBeenCalledWith({
      where: { tenantId: selfUser.tenantId, employeeId: { in: [selfUser.employeeId] }, status: "PENDING" },
      orderBy: { createdAt: "desc" },
      skip: 0,
      take: 10,
    });
    expect(adjustments.meta.total).toBe(1);

    const summaries = await service.summaries(selfUser, { from: "2027-01-01", to: "2027-01-31", page: 1, pageSize: 5, sortOrder: "desc" });
    expect(tx.attendanceDailySummary.findMany).toHaveBeenCalledWith({
      where: {
        AND: [
          { tenantId: selfUser.tenantId },
          { employeeId: { in: [selfUser.employeeId] } },
          { date: { gte: new Date("2027-01-01T00:00:00.000Z") } },
          { date: { lte: new Date("2027-01-31T00:00:00.000Z") } },
        ],
      },
      orderBy: { date: "desc" },
      skip: 0,
      take: 5,
    });
    expect(summaries.meta.pageSize).toBe(5);
  });
});
