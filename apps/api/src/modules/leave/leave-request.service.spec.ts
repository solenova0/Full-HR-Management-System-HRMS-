import type { AuthUser } from "../../common/decorators";
import { LeaveService } from "./leave.service";

const user: AuthUser = {
  userId: "11111111-1111-4111-8111-111111111111",
  tenantId: "22222222-2222-4222-8222-222222222222",
  membershipId: "33333333-3333-4333-8333-333333333333",
  sessionId: "44444444-4444-4444-8444-444444444444",
  email: "employee@example.com",
  firstName: "Taylor",
  lastName: "Ng",
  roles: [],
  permissions: ["leave:request", "leave:read_self"],
  dataScope: "SELF",
  employeeId: "emp-1",
};

const employee = {
  id: "emp-1",
  tenantId: user.tenantId,
  status: "ACTIVE",
  deletedAt: null,
  workScheduleId: "schedule-1",
  locationId: "loc-1",
  employmentType: "FULL_TIME",
  managerEmployeeId: "emp-manager",
};

const leaveType = {
  id: "type-1",
  tenantId: user.tenantId,
  name: "Annual Leave",
  code: "ANNUAL",
  color: "#2563eb",
  isActive: true,
  allowHalfDay: true,
};

const policy = {
  id: "policy-1",
  tenantId: user.tenantId,
  leaveTypeId: leaveType.id,
  locationId: null,
  employmentType: null,
  accrualMethod: "MONTHLY_ACCRUAL",
  accrualRateDays: "1.75",
  entitlementDays: "21",
  maxCarryOverDays: "5",
  carryOverExpiryMonths: 3,
  probationEligible: false,
  negativeBalanceAllowed: false,
  effectiveFrom: new Date("2027-01-01T00:00:00.000Z"),
  effectiveTo: null,
};

const balance = {
  id: "balance-1",
  tenantId: user.tenantId,
  employeeId: employee.id,
  leaveTypeId: leaveType.id,
  year: 2027,
  entitledDays: "21.00",
  accruedDays: "0.00",
  carryOverDays: "0.00",
  adjustmentDays: "0.00",
  usedDays: "0.00",
  pendingDays: "0.00",
};

const requestRow = {
  id: "request-1",
  tenantId: user.tenantId,
  employeeId: employee.id,
  leaveTypeId: leaveType.id,
  startDate: new Date("2027-01-04T00:00:00.000Z"),
  endDate: new Date("2027-01-08T00:00:00.000Z"),
  startHalfDay: false,
  endHalfDay: false,
  totalDays: "4.00",
  reason: "Family trip",
  handoverNote: "Docs updated",
  status: "PENDING",
  currentApproverEmployeeId: "emp-manager",
  createdAt: new Date("2027-01-02T09:00:00.000Z"),
};

function makeHarness(options: {
  employee?: unknown;
  leaveType?: unknown;
  overlapping?: unknown;
  holidays?: unknown[];
  balance?: unknown;
  request?: unknown;
  workingDays?: { dayOfWeek: number; isWorkingDay: boolean }[];
} = {}) {
  const balanceRow = options.balance === undefined ? balance : options.balance;
  const request = options.request === undefined ? requestRow : options.request;
  const tx = {
    employee: {
      findUnique: jest.fn().mockResolvedValue(options.employee === undefined ? employee : options.employee),
      findMany: jest.fn().mockResolvedValue([{ id: employee.id, firstName: "Taylor", lastName: "Ng", employeeNumber: "EMP-001" }]),
    },
    leaveType: {
      findUnique: jest.fn().mockResolvedValue(options.leaveType === undefined ? leaveType : options.leaveType),
      findMany: jest.fn().mockResolvedValue([leaveType]),
    },
    leaveRequest: {
      findFirst: jest.fn().mockResolvedValue(options.overlapping ?? null),
      create: jest.fn().mockResolvedValue(request),
      findMany: jest.fn().mockResolvedValue([request]),
      count: jest.fn().mockResolvedValue(1),
      findUnique: jest.fn().mockResolvedValue(request),
    },
    leaveRequestDay: {
      createMany: jest.fn().mockResolvedValue({ count: 4 }),
      findMany: jest.fn().mockResolvedValue([]),
    },
    leaveApproval: {
      create: jest.fn().mockResolvedValue({}),
      findMany: jest.fn().mockResolvedValue([]),
    },
    leavePolicy: { findMany: jest.fn().mockResolvedValue([policy]) },
    leaveBalance: {
      findUnique: jest.fn().mockResolvedValue(options.balance === undefined ? balance : options.balance),
      create: jest.fn().mockResolvedValue(balanceRow),
      update: jest.fn().mockResolvedValue(balanceRow),
      findMany: jest.fn().mockResolvedValue([]),
    },
    leaveLedger: { create: jest.fn().mockResolvedValue({}) },
    workSchedule: { findFirst: jest.fn().mockResolvedValue({ id: "schedule-default" }) },
    workScheduleDay: {
      findMany: jest.fn().mockResolvedValue(
        options.workingDays === undefined
          ? [1, 2, 3, 4, 5].map((dayOfWeek) => ({ dayOfWeek, isWorkingDay: true }))
          : options.workingDays,
      ),
    },
    holiday: {
      findMany: jest.fn().mockResolvedValue(
        options.holidays === undefined
          ? [{ date: new Date("2027-01-06T00:00:00.000Z"), locationId: null, recurring: false }]
          : options.holidays,
      ),
    },
    offboardingInstance: { findUnique: jest.fn() },
  };
  const tenantPrisma = { run: jest.fn((_tenantId: string, callback: (client: typeof tx) => unknown) => callback(tx)) };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const access = { assertVisible: jest.fn().mockResolvedValue(undefined), visibleEmployeeIds: jest.fn().mockResolvedValue([employee.id]) };
  const service = new LeaveService(tenantPrisma as never, audit as never, access as never);
  return { service, tx, audit, access };
}

const requestInput = {
  leaveTypeId: leaveType.id,
  startDate: "2027-01-04",
  endDate: "2027-01-08",
  startHalfDay: false,
  endHalfDay: false,
  reason: "Family trip",
  handoverNote: "Docs updated",
};

describe("LeaveService requests", () => {
  it("creates a leave request with working days, pending balance, ledger, and audit", async () => {
    const { service, tx, audit } = makeHarness();

    const result = await service.createRequest(user, requestInput);

    expect(tx.leaveRequest.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        tenantId: user.tenantId,
        employeeId: employee.id,
        leaveTypeId: leaveType.id,
        startDate: new Date("2027-01-04T00:00:00.000Z"),
        endDate: new Date("2027-01-08T00:00:00.000Z"),
        totalDays: "4.00",
        status: "PENDING",
        currentApproverEmployeeId: "emp-manager",
      }),
    });
    expect(tx.leaveRequestDay.createMany).toHaveBeenCalledWith({
      data: [
        { tenantId: user.tenantId, leaveRequestId: requestRow.id, date: new Date("2027-01-04T00:00:00.000Z"), portion: "FULL", days: "1.00" },
        { tenantId: user.tenantId, leaveRequestId: requestRow.id, date: new Date("2027-01-05T00:00:00.000Z"), portion: "FULL", days: "1.00" },
        { tenantId: user.tenantId, leaveRequestId: requestRow.id, date: new Date("2027-01-07T00:00:00.000Z"), portion: "FULL", days: "1.00" },
        { tenantId: user.tenantId, leaveRequestId: requestRow.id, date: new Date("2027-01-08T00:00:00.000Z"), portion: "FULL", days: "1.00" },
      ],
    });
    expect(tx.leaveApproval.create).toHaveBeenCalledWith({
      data: {
        tenantId: user.tenantId,
        leaveRequestId: requestRow.id,
        approverEmployeeId: "emp-manager",
        decision: "PENDING",
      },
    });
    expect(tx.leaveBalance.update).toHaveBeenCalledWith({
      where: { id: balance.id },
      data: { pendingDays: "4.00" },
    });
    expect(tx.leaveLedger.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        deltaDays: "-4.00",
        entryType: "REQUEST",
        referenceId: requestRow.id,
      }),
    });
    expect(audit.record).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ action: "leave.requested", after: expect.objectContaining({ totalDays: 4 }) }),
    );
    expect(result).toMatchObject({ id: requestRow.id, totalDays: "4.00" });
    expect((result as { days: unknown[] }).days).toHaveLength(4);
  });

  it("handles half-day boundaries and rejects half-days for disallowed types", async () => {
    const { service, tx } = makeHarness({
      request: { ...requestRow, startDate: new Date("2027-01-04T00:00:00.000Z"), endDate: new Date("2027-01-04T00:00:00.000Z"), totalDays: "0.50" },
    });

    const result = await service.createRequest(user, {
      ...requestInput,
      endDate: "2027-01-04",
      startHalfDay: true,
      endHalfDay: false,
    });
    expect(result.totalDays).toBe("0.50");
    expect(tx.leaveRequestDay.createMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({ portion: "MORNING", days: "0.50" })],
    });

    const disallowed = makeHarness({ leaveType: { ...leaveType, allowHalfDay: false } });
    await expect(disallowed.service.createRequest(user, { ...requestInput, startHalfDay: true })).rejects.toMatchObject({
      status: 400,
      response: { code: "HALF_DAY_NOT_ALLOWED" },
    });
  });

  it("rejects overlapping requests and invalid employees or leave types", async () => {
    const overlap = makeHarness({ overlapping: requestRow });
    await expect(overlap.service.createRequest(user, requestInput)).rejects.toMatchObject({
      status: 409,
      response: { code: "LEAVE_OVERLAP" },
    });
    expect(overlap.tx.leaveBalance.update).not.toHaveBeenCalled();

    const missingEmployee = makeHarness({ employee: null });
    await expect(missingEmployee.service.createRequest(user, requestInput)).rejects.toMatchObject({
      status: 404,
      response: { code: "EMPLOYEE_NOT_FOUND" },
    });

    const terminated = makeHarness({ employee: { ...employee, status: "TERMINATED" } });
    await expect(terminated.service.createRequest(user, requestInput)).rejects.toMatchObject({
      status: 400,
      response: { code: "EMPLOYEE_TERMINATED" },
    });

    const inactiveType = makeHarness({ leaveType: { ...leaveType, isActive: false } });
    await expect(inactiveType.service.createRequest(user, requestInput)).rejects.toMatchObject({
      status: 400,
      response: { code: "INVALID_LEAVE_TYPE" },
    });

    const unlinked = makeHarness();
    await expect(unlinked.service.createRequest({ ...user, employeeId: null }, requestInput)).rejects.toMatchObject({
      status: 400,
      response: { code: "EMPLOYEE_REQUIRED" },
    });
  });

  it("rejects requests with no working days or insufficient balance", async () => {
    const noWorkingDays = makeHarness({ holidays: [{ date: new Date("2027-01-04T00:00:00.000Z"), locationId: null, recurring: false }] });
    noWorkingDays.tx.workScheduleDay.findMany.mockResolvedValue([{ dayOfWeek: 1, isWorkingDay: false }]);
    await expect(
      noWorkingDays.service.createRequest(user, { ...requestInput, endDate: "2027-01-04" }),
    ).rejects.toMatchObject({ status: 400, response: { code: "NO_WORKING_DAYS" } });

    const insufficient = makeHarness({
      balance: { ...balance, entitledDays: "1.00", accruedDays: "0.00", carryOverDays: "0.00" },
    });
    await expect(insufficient.service.createRequest(user, requestInput)).rejects.toMatchObject({
      status: 409,
      response: { code: "INSUFFICIENT_LEAVE_BALANCE" },
    });
  });

  it("lists scoped requests with employee and leave type summaries", async () => {
    const { service, tx } = makeHarness();
    const result = await service.listRequests(
      { ...user, permissions: ["leave:read_all"] },
      { page: 1, pageSize: 10, sortOrder: "desc", status: "PENDING", leaveTypeId: leaveType.id, from: "2027-01-01", to: "2027-01-31", search: "family" },
    );

    expect(tx.leaveRequest.findMany).toHaveBeenCalledWith({
      where: {
        AND: [
          { tenantId: user.tenantId },
          { status: "PENDING" },
          { leaveTypeId: leaveType.id },
          { endDate: { gte: new Date("2027-01-01T00:00:00.000Z") } },
          { startDate: { lte: new Date("2027-01-31T00:00:00.000Z") } },
          { reason: { contains: "family", mode: "insensitive" } },
        ],
      },
      orderBy: { createdAt: "desc" },
      skip: 0,
      take: 10,
    });
    expect(result.data[0]).toMatchObject({
      id: requestRow.id,
      employee: { id: employee.id, firstName: "Taylor" },
      leaveType: { id: leaveType.id, code: "ANNUAL" },
    });
    expect(result.meta).toMatchObject({ total: 1, page: 1, pageSize: 10 });
  });

  it("gets request detail and enforces tenant and self scope", async () => {
    const { service, tx } = makeHarness();
    const detail = await service.getRequest(user, requestRow.id);
    expect(tx.leaveRequestDay.findMany).toHaveBeenCalledWith({ where: { leaveRequestId: requestRow.id }, orderBy: { date: "asc" } });
    expect(detail).toMatchObject({ id: requestRow.id, employee: { id: employee.id }, leaveType: { id: leaveType.id } });

    const other = makeHarness({ request: { ...requestRow, employeeId: "emp-2" } });
    await expect(other.service.getRequest(user, requestRow.id)).rejects.toMatchObject({
      status: 403,
      response: { code: "EMPLOYEE_OUT_OF_SCOPE" },
    });

    const missing = makeHarness({ request: null });
    await expect(missing.service.getRequest(user, requestRow.id)).rejects.toMatchObject({
      status: 404,
      response: { code: "LEAVE_REQUEST_NOT_FOUND" },
    });
  });
});
