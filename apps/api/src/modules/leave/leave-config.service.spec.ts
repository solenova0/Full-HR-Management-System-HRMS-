import type { AuthUser } from "../../common/decorators";
import { LeaveService } from "./leave.service";

const user: AuthUser = {
  userId: "11111111-1111-4111-8111-111111111111",
  tenantId: "22222222-2222-4222-8222-222222222222",
  membershipId: "33333333-3333-4333-8333-333333333333",
  sessionId: "44444444-4444-4444-8444-444444444444",
  email: "hr@example.com",
  firstName: "Hana",
  lastName: "Reyes",
  roles: [],
  permissions: ["leave:manage"],
  dataScope: "TENANT",
  employeeId: null,
};

const leaveType = {
  id: "type-1",
  tenantId: user.tenantId,
  name: "Annual Leave",
  code: "ANNUAL",
  color: "#2563eb",
  requiresApproval: true,
  allowHalfDay: true,
  requiresDocumentAfterDays: 0,
  isActive: true,
  description: null,
};

const policy = {
  id: "policy-1",
  tenantId: user.tenantId,
  leaveTypeId: leaveType.id,
  locationId: null,
  employmentType: null,
  accrualMethod: "MONTHLY_ACCRUAL",
  accrualFrequency: "MONTHLY",
  accrualRateDays: "1.75",
  entitlementDays: "21",
  maxCarryOverDays: "5",
  carryOverExpiryMonths: 3,
  probationEligible: false,
  negativeBalanceAllowed: false,
  effectiveFrom: new Date("2027-01-01T00:00:00.000Z"),
  effectiveTo: null,
};

function makeHarness(overrides: {
  leaveType?: unknown;
  duplicateType?: unknown;
  policy?: unknown;
  location?: unknown;
  counts?: [number, number, number];
} = {}) {
  const typeRow = overrides.leaveType === undefined ? leaveType : overrides.leaveType;
  const policyRow = overrides.policy === undefined ? policy : overrides.policy;
  const [policyCount, requestCount, balanceCount] = overrides.counts ?? [0, 0, 0];
  const tx = {
    leaveType: {
      findMany: jest.fn().mockResolvedValue([leaveType]),
      findUnique: jest.fn().mockResolvedValue(typeRow),
      create: jest.fn().mockResolvedValue(leaveType),
      update: jest.fn().mockResolvedValue({ ...leaveType, ...(typeRow as object) }),
      delete: jest.fn().mockResolvedValue(leaveType),
    },
    leavePolicy: {
      findMany: jest.fn().mockResolvedValue([policy]),
      findUnique: jest.fn().mockResolvedValue(policyRow),
      create: jest.fn().mockResolvedValue(policy),
      update: jest.fn().mockResolvedValue(policy),
      delete: jest.fn().mockResolvedValue(policy),
      count: jest.fn().mockResolvedValue(policyCount),
    },
    leaveRequest: { count: jest.fn().mockResolvedValue(requestCount) },
    leaveBalance: { count: jest.fn().mockResolvedValue(balanceCount) },
    location: { findUnique: jest.fn().mockResolvedValue(overrides.location === undefined ? { id: "loc-1", tenantId: user.tenantId } : overrides.location) },
  };
  if (overrides.duplicateType !== undefined) {
    tx.leaveType.findUnique.mockResolvedValueOnce(overrides.duplicateType);
  }
  const tenantPrisma = { run: jest.fn((_tenantId: string, callback: (client: typeof tx) => unknown) => callback(tx)) };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const access = { assertVisible: jest.fn(), visibleEmployeeIds: jest.fn() };
  const service = new LeaveService(tenantPrisma as never, audit as never, access as never);
  return { service, tx, audit };
}

describe("LeaveService configuration", () => {
  it("lists leave types with their policies", async () => {
    const { service } = makeHarness();
    const result = await service.listTypes(user);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ id: leaveType.id, policies: [policy] });
  });

  it("creates a leave type with an uppercase code and audits it", async () => {
    const { service, tx, audit } = makeHarness({ duplicateType: null });
    const result = await service.createType(user, {
      name: "Sick Leave",
      code: "sick",
      color: "#ff0000",
      requiresApproval: true,
      allowHalfDay: false,
      requiresDocumentAfterDays: 2,
    });
    expect(tx.leaveType.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ tenantId: user.tenantId, code: "SICK" }),
    });
    expect(audit.record).toHaveBeenCalledWith(tx, expect.objectContaining({ action: "leave_type.created", entityType: "LeaveType" }));
    expect(result.id).toBe(leaveType.id);
  });

  it("rejects duplicate leave type codes on create and update", async () => {
    const createHarness = makeHarness({ duplicateType: leaveType });
    await expect(
      createHarness.service.createType(user, {
        name: "Annual",
        code: "annual",
        color: "#2563eb",
        requiresApproval: true,
        allowHalfDay: true,
        requiresDocumentAfterDays: 0,
      }),
    ).rejects.toMatchObject({ status: 409, response: { code: "LEAVE_TYPE_CODE_TAKEN" } });

    const updateHarness = makeHarness();
    updateHarness.tx.leaveType.findUnique
      .mockReset()
      .mockResolvedValueOnce(leaveType)
      .mockResolvedValueOnce({ ...leaveType, id: "type-2", code: "SICK" });
    await expect(updateHarness.service.updateType(user, leaveType.id, { code: "sick" })).rejects.toMatchObject({
      status: 409,
      response: { code: "LEAVE_TYPE_CODE_TAKEN" },
    });
  });

  it("rejects cross-tenant leave type updates and missing types", async () => {
    const crossTenant = makeHarness({ leaveType: { ...leaveType, tenantId: "other" } });
    await expect(crossTenant.service.updateType(user, leaveType.id, { name: "Other" })).rejects.toMatchObject({
      status: 404,
      response: { code: "LEAVE_TYPE_NOT_FOUND" },
    });
  });

  it("deactivates referenced leave types and deletes unreferenced ones", async () => {
    const referenced = makeHarness({ counts: [1, 0, 0] });
    await expect(referenced.service.deleteType(user, leaveType.id)).resolves.toEqual({ deleted: true, deactivated: true });
    expect(referenced.tx.leaveType.update).toHaveBeenCalledWith({ where: { id: leaveType.id }, data: { isActive: false } });
    expect(referenced.tx.leaveType.delete).not.toHaveBeenCalled();
    expect(referenced.audit.record).toHaveBeenCalledWith(
      referenced.tx,
      expect.objectContaining({ action: "leave_type.deactivated" }),
    );

    const unreferenced = makeHarness({ counts: [0, 0, 0] });
    await expect(unreferenced.service.deleteType(user, leaveType.id)).resolves.toEqual({ deleted: true, deactivated: false });
    expect(unreferenced.tx.leaveType.delete).toHaveBeenCalledWith({ where: { id: leaveType.id } });
    expect(unreferenced.audit.record).toHaveBeenCalledWith(
      unreferenced.tx,
      expect.objectContaining({ action: "leave_type.deleted" }),
    );
  });

  it("creates a policy after validating the leave type, location, and date range", async () => {
    const { service, tx, audit } = makeHarness();
    await service.createPolicy(user, {
      leaveTypeId: leaveType.id,
      locationId: "loc-1",
      employmentType: "FULL_TIME",
      accrualMethod: "MONTHLY_ACCRUAL",
      accrualFrequency: "MONTHLY",
      accrualRateDays: 1.75,
      entitlementDays: 21,
      maxCarryOverDays: 5,
      carryOverExpiryMonths: 3,
      probationEligible: false,
      negativeBalanceAllowed: false,
      effectiveFrom: "2027-01-01",
      effectiveTo: "2027-12-31",
    });
    expect(tx.leavePolicy.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        tenantId: user.tenantId,
        leaveTypeId: leaveType.id,
        locationId: "loc-1",
        effectiveFrom: new Date("2027-01-01T00:00:00.000Z"),
        effectiveTo: new Date("2027-12-31T00:00:00.000Z"),
      }),
    });
    expect(audit.record).toHaveBeenCalledWith(tx, expect.objectContaining({ action: "leave_policy.created" }));

    const invalidType = makeHarness({ leaveType: null });
    await expect(
      invalidType.service.createPolicy(user, {
        leaveTypeId: leaveType.id,
        accrualMethod: "MONTHLY_ACCRUAL",
        accrualFrequency: "MONTHLY",
        accrualRateDays: 1.75,
        entitlementDays: 21,
        maxCarryOverDays: 5,
        carryOverExpiryMonths: 3,
        probationEligible: false,
        negativeBalanceAllowed: false,
        effectiveFrom: "2027-01-01",
      }),
    ).rejects.toMatchObject({ status: 400, response: { code: "INVALID_LEAVE_TYPE" } });

    const invalidLocation = makeHarness({ location: null });
    await expect(
      invalidLocation.service.createPolicy(user, {
        leaveTypeId: leaveType.id,
        locationId: "loc-1",
        accrualMethod: "MONTHLY_ACCRUAL",
        accrualFrequency: "MONTHLY",
        accrualRateDays: 1.75,
        entitlementDays: 21,
        maxCarryOverDays: 5,
        carryOverExpiryMonths: 3,
        probationEligible: false,
        negativeBalanceAllowed: false,
        effectiveFrom: "2027-01-01",
      }),
    ).rejects.toMatchObject({ status: 400, response: { code: "INVALID_LOCATION" } });

    const invalidRange = makeHarness();
    await expect(
      invalidRange.service.createPolicy(user, {
        leaveTypeId: leaveType.id,
        accrualMethod: "MONTHLY_ACCRUAL",
        accrualFrequency: "MONTHLY",
        accrualRateDays: 1.75,
        entitlementDays: 21,
        maxCarryOverDays: 5,
        carryOverExpiryMonths: 3,
        probationEligible: false,
        negativeBalanceAllowed: false,
        effectiveFrom: "2027-12-01",
        effectiveTo: "2027-01-01",
      }),
    ).rejects.toMatchObject({ status: 400, response: { code: "INVALID_DATE_RANGE" } });
  });

  it("updates policy dates and rejects inverted ranges", async () => {
    const { service, tx, audit } = makeHarness();
    await service.updatePolicy(user, policy.id, { entitlementDays: 25, effectiveFrom: "2027-02-01" });
    expect(tx.leavePolicy.update).toHaveBeenCalledWith({
      where: { id: policy.id },
      data: expect.objectContaining({ entitlementDays: 25, effectiveFrom: new Date("2027-02-01T00:00:00.000Z") }),
    });
    expect(audit.record).toHaveBeenCalledWith(tx, expect.objectContaining({ action: "leave_policy.updated" }));

    const existingEnded = makeHarness({ policy: { ...policy, effectiveFrom: new Date("2027-06-01T00:00:00.000Z") } });
    await expect(existingEnded.service.updatePolicy(user, policy.id, { effectiveTo: "2027-01-01" })).rejects.toMatchObject({
      status: 400,
      response: { code: "INVALID_DATE_RANGE" },
    });
  });

  it("deletes existing tenant policies and hides cross-tenant ones", async () => {
    const { service, tx, audit } = makeHarness();
    await expect(service.deletePolicy(user, policy.id)).resolves.toEqual({ deleted: true });
    expect(tx.leavePolicy.delete).toHaveBeenCalledWith({ where: { id: policy.id } });
    expect(audit.record).toHaveBeenCalledWith(tx, expect.objectContaining({ action: "leave_policy.deleted" }));

    const crossTenant = makeHarness({ policy: { ...policy, tenantId: "other" } });
    await expect(crossTenant.service.deletePolicy(user, policy.id)).rejects.toMatchObject({
      status: 404,
      response: { code: "LEAVE_POLICY_NOT_FOUND" },
    });
  });
});
