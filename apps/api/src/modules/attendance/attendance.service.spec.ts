import type { AuthUser } from "../../common/decorators";
import { AttendanceService } from "./attendance.service";

const user: AuthUser = {
  userId: "11111111-1111-4111-8111-111111111111",
  tenantId: "22222222-2222-4222-8222-222222222222",
  membershipId: "33333333-3333-4333-8333-333333333333",
  sessionId: "44444444-4444-4444-8444-444444444444",
  email: "employee@example.com",
  firstName: "Taylor",
  lastName: "Ng",
  roles: [],
  permissions: ["attendance:check_in", "attendance:read_self"],
  dataScope: "SELF",
  employeeId: "emp-1",
};

const employee = {
  id: "emp-1",
  tenantId: user.tenantId,
  status: "ACTIVE",
  deletedAt: null,
  workScheduleId: "schedule-1",
  managerEmployeeId: "emp-manager",
  userId: user.userId,
};

function scheduleDay(overrides: Record<string, unknown> = {}) {
  return {
    isWorkingDay: true,
    startTime: "09:00",
    endTime: "17:00",
    breakMinutes: 60,
    ...overrides,
  };
}

function makeHarness(options: {
  employee?: unknown;
  activeSession?: unknown;
  scheduleDay?: unknown;
  sessionId?: string;
} = {}) {
  const createdSession = {
    id: options.sessionId ?? "session-created",
    tenantId: user.tenantId,
    employeeId: employee.id,
    scheduleId: employee.workScheduleId,
    checkInAt: new Date("2027-01-04T09:10:00.000Z"),
    checkOutAt: null,
    status: "ACTIVE",
  };
  const tx = {
    employee: { findUnique: jest.fn().mockResolvedValue(options.employee === undefined ? employee : options.employee) },
    attendanceSession: {
      findFirst: jest.fn().mockResolvedValue(options.activeSession ?? null),
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn().mockResolvedValue(createdSession),
      update: jest.fn().mockImplementation(async ({ data }) => ({ ...createdSession, ...data, status: "COMPLETED" })),
    },
    workScheduleDay: { findUnique: jest.fn().mockResolvedValue(options.scheduleDay === undefined ? scheduleDay() : options.scheduleDay) },
    attendanceDailySummary: {
      upsert: jest.fn().mockResolvedValue({}),
      findUnique: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
    },
  };
  const tenantPrisma = { run: jest.fn((_tenantId: string, callback: (client: typeof tx) => unknown) => callback(tx)) };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const access = { assertVisible: jest.fn().mockResolvedValue(undefined), visibleEmployeeIds: jest.fn().mockResolvedValue([employee.id]) };
  const service = new AttendanceService(tenantPrisma as never, audit as never, access as never);
  return { service, tx, audit, access, tenantPrisma };
}

describe("AttendanceService", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date("2027-01-04T09:10:00.000Z"));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("checks in, computes late daily summary, and audits the session", async () => {
    const { service, tx, audit } = makeHarness();

    const result = await service.checkIn(user, { source: "WEB", notes: "Office badge" });

    expect(tx.attendanceSession.create).toHaveBeenCalledWith({
      data: {
        tenantId: user.tenantId,
        employeeId: employee.id,
        scheduleId: employee.workScheduleId,
        checkInAt: new Date("2027-01-04T09:10:00.000Z"),
        status: "ACTIVE",
        source: "WEB",
        notes: "Office badge",
        createdByUserId: user.userId,
      },
    });
    expect(tx.attendanceDailySummary.upsert).toHaveBeenCalledWith({
      where: { tenantId_employeeId_date: { tenantId: user.tenantId, employeeId: employee.id, date: new Date("2027-01-04T00:00:00.000Z") } },
      update: { scheduledMinutes: 420, workedMinutes: 0, overtimeMinutes: 0, status: "LATE" },
      create: expect.objectContaining({ scheduledMinutes: 420, workedMinutes: 0, status: "LATE" }),
    });
    expect(audit.record).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ action: "attendance.checked_in", entityType: "AttendanceSession", entityId: "session-created" }),
    );
    expect(result.id).toBe("session-created");
  });

  it("rejects a second active attendance session", async () => {
    const { service, tx } = makeHarness({ activeSession: { id: "existing", status: "ACTIVE" } });

    await expect(service.checkIn(user, { source: "WEB" })).rejects.toMatchObject({
      status: 409,
      response: { code: "ACTIVE_ATTENDANCE_EXISTS" },
    });
    expect(tx.attendanceSession.create).not.toHaveBeenCalled();
  });

  it("rejects attendance for terminated, missing, or out-of-scope employees", async () => {
    const terminated = makeHarness({ employee: { ...employee, status: "TERMINATED" } });
    await expect(terminated.service.checkIn(user, { source: "WEB" })).rejects.toMatchObject({ status: 400, response: { code: "EMPLOYEE_NOT_ACTIVE" } });

    const missing = makeHarness({ employee: null });
    await expect(missing.service.checkIn(user, { source: "WEB" })).rejects.toMatchObject({ status: 404, response: { code: "EMPLOYEE_NOT_FOUND" } });

    const other = makeHarness();
    await expect(other.service.checkIn(user, { employeeId: "emp-2", source: "MANUAL" })).rejects.toMatchObject({
      status: 403,
      response: { code: "MISSING_PERMISSION" },
    });
  });

  it("checks out an active session with overtime and refreshes the summary", async () => {
    jest.setSystemTime(new Date("2027-01-04T17:30:00.000Z"));
    const active = {
      id: "session-active",
      tenantId: user.tenantId,
      employeeId: employee.id,
      scheduleId: "schedule-1",
      checkInAt: new Date("2027-01-04T09:00:00.000Z"),
      status: "ACTIVE",
    };
    const { service, tx, audit } = makeHarness({ activeSession: active });

    const result = await service.checkOut(user, { notes: "Late finish" });

    expect(tx.attendanceSession.update).toHaveBeenCalledWith({
      where: { id: "session-active" },
      data: expect.objectContaining({
        checkOutAt: new Date("2027-01-04T17:30:00.000Z"),
        status: "COMPLETED",
        workedMinutes: 510,
        overtimeMinutes: 90,
        notes: "Late finish",
      }),
    });
    expect(tx.attendanceDailySummary.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: { scheduledMinutes: 420, workedMinutes: 510, overtimeMinutes: 90, status: "PRESENT" },
      }),
    );
    expect(audit.record).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ action: "attendance.checked_out", after: expect.objectContaining({ workedMinutes: 510, overtimeMinutes: 90 }) }),
    );
    expect(result).toMatchObject({ status: "COMPLETED", workedMinutes: 510, overtimeMinutes: 90 });
  });

  it("rejects checkout without an active session and malformed time ranges", async () => {
    const { service } = makeHarness();
    await expect(service.checkOut(user, {})).rejects.toMatchObject({
      status: 400,
      response: { code: "NO_ACTIVE_ATTENDANCE" },
    });

    const active = {
      id: "session-active",
      tenantId: user.tenantId,
      employeeId: employee.id,
      scheduleId: "schedule-1",
      checkInAt: new Date("2027-01-04T10:00:00.000Z"),
      status: "ACTIVE",
    };
    const { service: futureCheckIn } = makeHarness({ activeSession: active });
    await expect(futureCheckIn.checkOut(user, {})).rejects.toMatchObject({
      status: 400,
      response: { code: "INVALID_CHECKOUT_TIME" },
    });
  });

  it("returns today's active session and summary without an employee profile", async () => {
    const { service, tx } = makeHarness();
    await expect(service.today({ ...user, employeeId: null })).resolves.toEqual({ activeSession: null, summary: null });
    expect(tx.attendanceSession.findFirst).not.toHaveBeenCalled();

    await expect(service.today(user)).resolves.toEqual({ activeSession: null, summary: null });
    expect(tx.attendanceDailySummary.findUnique).toHaveBeenCalledWith({
      where: {
        tenantId_employeeId_date: {
          tenantId: user.tenantId,
          employeeId: employee.id,
          date: new Date("2027-01-04T00:00:00.000Z"),
        },
      },
    });
  });
});
