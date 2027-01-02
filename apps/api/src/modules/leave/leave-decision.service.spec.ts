import type { AuthUser } from "../../common/decorators";
import { LeaveService } from "./leave.service";

const manager: AuthUser = {
  userId: "11111111-1111-4111-8111-111111111111",
  tenantId: "22222222-2222-4222-8222-222222222222",
  membershipId: "33333333-3333-4333-8333-333333333333",
  sessionId: "44444444-4444-4444-8444-444444444444",
  email: "manager@example.com",
  firstName: "Morgan",
  lastName: "Lee",
  roles: [],
  permissions: ["leave:approve", "leave:manage", "leave:read_all"],
  dataScope: "TENANT",
  employeeId: "emp-manager",
};

const requester: AuthUser = {
  ...manager,
  email: "employee@example.com",
  permissions: ["leave:request", "leave:read_self"],
  dataScope: "SELF",
  employeeId: "emp-1",
};

const employee = {
  id: "emp-1",
  tenantId: manager.tenantId,
  status: "ACTIVE",
  deletedAt: null,
  locationId: "loc-1",
  employmentType: "FULL_TIME",
  workScheduleId: "schedule-1",
  managerEmployeeId: "emp-manager",
};

const leaveType = {
  id: "type-1",
  tenantId: manager.tenantId,
  name: "Annual Leave",
  code: "ANNUAL",
  color: "#2563eb",
  isActive: true,
};

const balance = {
  id: "balance-1",
  tenantId: manager.tenantId,
  employeeId: employee.id,
  leaveTypeId: leaveType.id,
  year: 2027,
  entitledDays: "21.00",
  accruedDays: "0.00",
  carryOverDays: "0.00",
  adjustmentDays: "0.00",
  usedDays: "0.00",
  pendingDays: "5.00",
};

const pendingRequest = {
  id: "request-1",
  tenantId: manager.tenantId,
  employeeId: employee.id,
  leaveTypeId: leaveType.id,
  startDate: new Date("2027-01-04T00:00:00.000Z"),
  endDate: new Date("2027-01-05T00:00:00.000Z"),
  status: "PENDING",
  totalDays: "2.00",
};

const policy = {
  id: "policy-1",
  tenantId: manager.tenantId,
  leaveTypeId: leaveType.id,
  locationId: null,
  employmentType: null,
  accrualMethod: "MONTHLY_ACCRUAL",
  accrualRateDays: "1.75",
  entitlementDays: "21",
  maxCarryOverDays: "5",
  carryOverExpiryMonths: 3,
  effectiveFrom: new Date("2027-01-01T00:00:00.000Z"),
  effectiveTo: null,
};

function makeHarness(options: {
  request?: unknown;
  balance?: unknown;
  days?: unknown[];
  approvals?: unknown[];
  employee?: unknown;
} = {}) {
  const request = options.request === undefined ? pendingRequest : options.request;
  const balanceRow = options.balance === undefined ? balance : options.balance;
  const days = options.days ?? [{ date: new Date("2027-01-04T00:00:00.000Z"), days: "2.00" }];
  const approvals = options.approvals ?? [{ id: "approval-1", decision: "PENDING" }];
  const tx = {
    leaveRequest: {
      findUnique: jest.fn().mockResolvedValue(request),
      update: jest.fn().mockImplementation(async ({ data }) => ({ ...(request as object), ...data })),
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
    },
    leaveRequestDay: { findMany: jest.fn().mockResolvedValue(days) },
    leaveApproval: {
      findMany: jest.fn().mockResolvedValue(approvals),
      update: jest.fn().mockResolvedValue({}),
      create: jest.fn().mockResolvedValue({}),
    },
    employee: {
      findUnique: jest.fn().mockResolvedValue(options.employee === undefined ? employee : options.employee),
      findMany: jest.fn().mockResolvedValue([employee]),
    },
    leaveBalance: {
      findUnique: jest.fn().mockResolvedValue(balanceRow),
      create: jest.fn().mockResolvedValue(balanceRow),
      update: jest.fn().mockResolvedValue(balanceRow),
      findMany: jest.fn().mockResolvedValue([balanceRow]),
      count: jest.fn().mockResolvedValue(0),
    },
    leavePolicy: { findMany: jest.fn().mockResolvedValue([policy]) },
    leaveType: { findMany: jest.fn().mockResolvedValue([leaveType]) },
    leaveLedger: { create: jest.fn().mockResolvedValue({}) },
    workScheduleDay: { findMany: jest.fn().mockResolvedValue([]) },
    workSchedule: { findFirst: jest.fn().mockResolvedValue(null) },
    holiday: { findMany: jest.fn().mockResolvedValue([]) },
  };
  const tenantPrisma = { run: jest.fn((_tenantId: string, callback: (client: typeof tx) => unknown) => callback(tx)) };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const access = { assertVisible: jest.fn().mockResolvedValue(undefined), visibleEmployeeIds: jest.fn().mockResolvedValue([employee.id]) };
  const service = new LeaveService(tenantPrisma as never, audit as never, access as never);
  return { service, tx, audit, access };
}

describe("LeaveService decisions and balances", () => {
  it("approves a request by moving pending days to used days", async () => {
    const { service, tx, audit } = makeHarness();

    const result = await service.decideRequest(manager, pendingRequest.id, { decision: "APPROVED", note: "Enjoy" });

    expect(tx.leaveBalance.update).toHaveBeenCalledWith({
      where: { id: balance.id },
      data: { pendingDays: "3.00", usedDays: "2.00" },
    });
    expect(tx.leaveApproval.update).toHaveBeenCalledWith({
      where: { id: "approval-1" },
      data: expect.objectContaining({ decision: "APPROVED", approverEmployeeId: "emp-manager", approverUserId: manager.userId }),
    });
    expect(tx.leaveRequest.update).toHaveBeenCalledWith({
      where: { id: pendingRequest.id },
      data: expect.objectContaining({ status: "APPROVED", currentApproverEmployeeId: null }),
    });
    expect(tx.leaveLedger.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ deltaDays: "0.00", entryType: "APPROVAL" }),
    });
    expect(audit.record).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ action: "leave.approved", before: { status: "PENDING" }, after: expect.objectContaining({ status: "APPROVED" }) }),
    );
    expect(result).toMatchObject({ status: "APPROVED" });
  });

  it("rejects a request by restoring pending days and recording a positive ledger entry", async () => {
    const { service, tx, audit } = makeHarness();

    await service.decideRequest(manager, pendingRequest.id, { decision: "REJECTED", note: "Coverage" });

    expect(tx.leaveBalance.update).toHaveBeenCalledWith({
      where: { id: balance.id },
      data: { pendingDays: "3.00" },
    });
    expect(tx.leaveLedger.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ deltaDays: "2.00", entryType: "REJECTION" }),
    });
    expect(audit.record).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ action: "leave.rejected", after: expect.objectContaining({ status: "REJECTED", note: "Coverage" }) }),
    );
  });

  it("creates an approval record when none exists and enforces visibility for team reviewers", async () => {
    const noApproval = makeHarness({ approvals: [] });
    await noApproval.service.decideRequest(
      { ...manager, permissions: ["leave:approve", "leave:read_team"], dataScope: "TEAM" },
      pendingRequest.id,
      { decision: "APPROVED" },
    );
    expect(noApproval.access.assertVisible).toHaveBeenCalledWith(noApproval.tx, expect.objectContaining({ dataScope: "TEAM" }), employee.id);
    expect(noApproval.tx.leaveApproval.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ leaveRequestId: pendingRequest.id, approverEmployeeId: "emp-manager", decision: "APPROVED" }),
    });
  });

  it("rejects missing, cross-tenant, undecided, and self-approved requests", async () => {
    const missing = makeHarness({ request: null });
    await expect(missing.service.decideRequest(manager, pendingRequest.id, { decision: "APPROVED" })).rejects.toMatchObject({
      status: 404,
      response: { code: "LEAVE_REQUEST_NOT_FOUND" },
    });

    const crossTenant = makeHarness({ request: { ...pendingRequest, tenantId: "other" } });
    await expect(crossTenant.service.decideRequest(manager, pendingRequest.id, { decision: "APPROVED" })).rejects.toMatchObject({
      status: 404,
    });

    const decided = makeHarness({ request: { ...pendingRequest, status: "APPROVED" } });
    await expect(decided.service.decideRequest(manager, pendingRequest.id, { decision: "REJECTED" })).rejects.toMatchObject({
      status: 409,
      response: { code: "LEAVE_REQUEST_NOT_PENDING" },
    });

    const self = makeHarness();
    await expect(self.service.decideRequest(requester, pendingRequest.id, { decision: "APPROVED" })).rejects.toMatchObject({
      status: 403,
      response: { code: "SELF_APPROVAL_FORBIDDEN" },
    });

    const noPermission = makeHarness();
    await expect(
      noPermission.service.decideRequest({ ...manager, permissions: ["leave:read_all"] }, pendingRequest.id, { decision: "APPROVED" }),
    ).rejects.toMatchObject({ status: 403, response: { code: "MISSING_PERMISSION" } });
  });

  it("cancels pending and approved requests while restoring the correct balance bucket", async () => {
    const pending = makeHarness();
    const pendingResult = await pending.service.cancelRequest(requester, pendingRequest.id);
    expect(pending.tx.leaveBalance.update).toHaveBeenCalledWith({
      where: { id: balance.id },
      data: { pendingDays: "3.00" },
    });
    expect(pending.tx.leaveLedger.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ deltaDays: "2.00", entryType: "CANCELLATION" }),
    });
    expect(pending.audit.record).toHaveBeenCalledWith(
      pending.tx,
      expect.objectContaining({ action: "leave.cancelled", before: { status: "PENDING" }, after: { status: "CANCELLED" } }),
    );
    expect(pendingResult).toMatchObject({ status: "CANCELLED" });

    const approved = makeHarness({
      request: { ...pendingRequest, status: "APPROVED" },
      balance: { ...balance, usedDays: "4.00", pendingDays: "0.00" },
    });
    await approved.service.cancelRequest(requester, pendingRequest.id);
    expect(approved.tx.leaveBalance.update).toHaveBeenCalledWith({
      where: { id: balance.id },
      data: { usedDays: "2.00" },
    });
  });

  it("rejects cancelled or rejected cancellations, other employees, and missing permissions", async () => {
    for (const status of ["CANCELLED", "REJECTED"]) {
      const closed = makeHarness({ request: { ...pendingRequest, status } });
      await expect(closed.service.cancelRequest(requester, pendingRequest.id)).rejects.toMatchObject({
        status: 409,
        response: { code: "LEAVE_REQUEST_ALREADY_CLOSED" },
      });
    }

    const other = makeHarness({ request: { ...pendingRequest, employeeId: "emp-2" } });
    await expect(other.service.cancelRequest(requester, pendingRequest.id)).rejects.toMatchObject({
      status: 403,
      response: { code: "LEAVE_CANCEL_FORBIDDEN" },
    });

    const noPermission = makeHarness();
    await expect(
      noPermission.service.cancelRequest({ ...requester, permissions: ["leave:read_self"] }, pendingRequest.id),
    ).rejects.toMatchObject({ status: 403, response: { code: "MISSING_PERMISSION" } });

    const missing = makeHarness({ request: null });
    await expect(missing.service.cancelRequest(requester, pendingRequest.id)).rejects.toMatchObject({
      status: 404,
      response: { code: "LEAVE_REQUEST_NOT_FOUND" },
    });
  });

  it("returns balances with computed availability and enforces balance query scope", async () => {
    const { service, tx } = makeHarness();
    const rows = await service.balances(requester, { year: 2027 });

    expect(tx.leaveBalance.findUnique).toHaveBeenCalledWith({
      where: { tenantId_employeeId_leaveTypeId_year: { tenantId: manager.tenantId, employeeId: employee.id, leaveTypeId: leaveType.id, year: 2027 } },
    });
    expect(rows).toEqual([
      expect.objectContaining({
        id: balance.id,
        availableDays: "16.00",
        leaveType: { id: leaveType.id, name: "Annual Leave", code: "ANNUAL", color: "#2563eb" },
      }),
    ]);

    const forbidden = makeHarness();
    await expect(
      forbidden.service.balances({ ...manager, permissions: ["leave:read_self"] }, { employeeId: "emp-2", year: 2027 }),
    ).rejects.toMatchObject({ status: 403, response: { code: "EMPLOYEE_OUT_OF_SCOPE" } });

    const unlinked = makeHarness();
    await expect(unlinked.service.balances({ ...requester, employeeId: null }, { year: 2027 })).resolves.toEqual([]);
    await expect(
      unlinked.service.balances({ ...manager, permissions: [] }, { year: 2027 }),
    ).rejects.toMatchObject({ status: 403, response: { code: "MISSING_PERMISSION" } });
  });
});
