import type { AuthUser } from "./decorators";
import { AccessService } from "./access.service";

const baseUser: AuthUser = {
  userId: "11111111-1111-4111-8111-111111111111",
  tenantId: "22222222-2222-4222-8222-222222222222",
  membershipId: "33333333-3333-4333-8333-333333333333",
  sessionId: "44444444-4444-4444-8444-444444444444",
  email: "manager@example.com",
  firstName: "Morgan",
  lastName: "Lee",
  roles: [],
  permissions: [],
  dataScope: "TEAM",
  employeeId: "emp-manager",
};

const employees = [
  { id: "emp-manager", managerEmployeeId: null, departmentId: "dept-sales", locationId: "loc-1" },
  { id: "emp-report", managerEmployeeId: "emp-manager", departmentId: "dept-sales-east", locationId: "loc-1" },
  { id: "emp-indirect", managerEmployeeId: "emp-report", departmentId: "dept-sales-east", locationId: "loc-2" },
  { id: "emp-other", managerEmployeeId: "emp-other-boss", departmentId: "dept-eng", locationId: "loc-2" },
];

function makeTx() {
  return {
    employee: { findMany: jest.fn().mockResolvedValue(employees) },
    department: {
      findMany: jest.fn().mockResolvedValue([
        { id: "dept-company", parentId: null },
        { id: "dept-sales", parentId: "dept-company" },
        { id: "dept-sales-east", parentId: "dept-sales" },
        { id: "dept-eng", parentId: "dept-company" },
      ]),
    },
  };
}

describe("AccessService", () => {
  const service = new AccessService();

  it("returns unrestricted access for tenant scope", async () => {
    const tx = makeTx();
    await expect(service.visibleEmployeeIds(tx as never, { ...baseUser, dataScope: "TENANT" })).resolves.toBeNull();
    expect(tx.employee.findMany).not.toHaveBeenCalled();
  });

  it("returns no employees without an employee record and self only for self scope", async () => {
    const tx = makeTx();
    await expect(service.visibleEmployeeIds(tx as never, { ...baseUser, dataScope: "SELF", employeeId: null })).resolves.toEqual([]);
    await expect(service.visibleEmployeeIds(tx as never, { ...baseUser, dataScope: "SELF" })).resolves.toEqual([
      "emp-manager",
    ]);
  });

  it("resolves team scope through nested reporting lines", async () => {
    const tx = makeTx();
    const ids = await service.visibleEmployeeIds(tx as never, baseUser);
    expect(ids?.sort()).toEqual(["emp-indirect", "emp-manager", "emp-report"]);
  });

  it("resolves department scope through child departments and location scope by location", async () => {
    const tx = makeTx();
    const departmentIds = await service.visibleEmployeeIds(tx as never, {
      ...baseUser,
      dataScope: "DEPARTMENT",
    });
    expect(departmentIds?.sort()).toEqual(["emp-indirect", "emp-manager", "emp-report"]);

    const locationIds = await service.visibleEmployeeIds(tx as never, { ...baseUser, dataScope: "LOCATION" });
    expect(locationIds?.sort()).toEqual(["emp-manager", "emp-report"]);
  });

  it("falls back to self for location scope when the employee has no record", async () => {
    const tx = makeTx();
    await expect(
      service.visibleEmployeeIds(tx as never, { ...baseUser, dataScope: "LOCATION", employeeId: "emp-missing" }),
    ).resolves.toEqual(["emp-missing"]);
  });

  it("asserts visibility and builds query filters from scope", async () => {
    const tx = makeTx();
    await expect(service.assertVisible(tx as never, baseUser, "emp-report")).resolves.toBeUndefined();
    await expect(service.assertVisible(tx as never, baseUser, "emp-other")).rejects.toMatchObject({
      status: 403,
    });
    await expect(service.visibleEmployeeFilter(tx as never, baseUser)).resolves.toEqual({
      id: { in: ["emp-manager", "emp-report", "emp-indirect"] },
    });
    await expect(
      service.visibleEmployeeFilter(tx as never, { ...baseUser, dataScope: "TENANT" }),
    ).resolves.toEqual({});
  });
});
