import type { AuthUser } from "../../common/decorators";
import { OrganizationService } from "./organization.service";

const user: AuthUser = {
  userId: "11111111-1111-4111-8111-111111111111",
  tenantId: "22222222-2222-4222-8222-222222222222",
  membershipId: "33333333-3333-4333-8333-333333333333",
  sessionId: "44444444-4444-4444-8444-444444444444",
  email: "hr@example.com",
  firstName: "Hana",
  lastName: "Reyes",
  roles: [],
  permissions: ["organization:manage"],
  dataScope: "TENANT",
  employeeId: null,
};

const location = {
  id: "loc-1",
  tenantId: user.tenantId,
  name: "Cairo HQ",
  code: "CAI",
  city: "Cairo",
  timezone: "Africa/Cairo",
};
const department = {
  id: "dept-1",
  tenantId: user.tenantId,
  name: "People Ops",
  code: "POPS",
  parentId: null,
  managerEmployeeId: null,
  description: null,
};

function makeHarness(options: {
  locations?: Record<string, unknown>;
  departments?: Record<string, unknown>;
  locationDuplicate?: unknown;
  departmentDuplicate?: unknown;
  locationEmployeeCount?: number;
  departmentCounts?: { employees?: number; children?: number; positions?: number };
  departmentEmployeeGroups?: unknown[];
} = {}) {
  const locations = options.locations ?? {
    "loc-1": location,
  };
  const departments = options.departments ?? {
    "dept-1": department,
    "dept-2": { ...department, id: "dept-2", name: "Engineering", code: "ENG", parentId: null },
  };
  const tx = {
    location: {
      findMany: jest.fn().mockResolvedValue([location]),
      count: jest.fn().mockResolvedValue(1),
      findUnique: jest.fn().mockImplementation(async ({ where }: { where: { id?: string; tenantId_code?: unknown } }) => {
        if (where.tenantId_code) return options.locationDuplicate ?? null;
        return locations[where.id ?? ""] ?? null;
      }),
      create: jest.fn().mockResolvedValue(location),
      update: jest.fn().mockImplementation(async ({ data }) => ({ ...location, ...data })),
      delete: jest.fn().mockResolvedValue(location),
    },
    department: {
      findMany: jest.fn().mockResolvedValue([department]),
      count: jest.fn().mockResolvedValue(0),
      groupBy: jest.fn().mockResolvedValue(options.departmentEmployeeGroups ?? [{ departmentId: department.id, _count: { _all: 3 } }]),
      findUnique: jest.fn().mockImplementation(async ({ where }: { where: { id?: string; tenantId_code?: unknown } }) => {
        if (where.tenantId_code) return options.departmentDuplicate ?? null;
        return departments[where.id ?? ""] ?? null;
      }),
      create: jest.fn().mockResolvedValue(department),
      update: jest.fn().mockImplementation(async ({ data }) => ({ ...department, ...data })),
      delete: jest.fn().mockResolvedValue(department),
    },
    employee: {
      findUnique: jest.fn().mockImplementation(async ({ where }: { where: { id: string } }) => {
        if (where.id === "missing-manager") return null;
        return { id: where.id, tenantId: user.tenantId };
      }),
      count: jest.fn().mockResolvedValue(options.locationEmployeeCount ?? 0),
      groupBy: jest.fn().mockResolvedValue(options.departmentEmployeeGroups ?? [{ departmentId: department.id, _count: { _all: 3 } }]),
    },
    position: { count: jest.fn().mockResolvedValue(options.departmentCounts?.positions ?? 0) },
  };
  if (options.locationEmployeeCount !== undefined) {
    tx.employee.count.mockResolvedValue(options.locationEmployeeCount);
  }
  if (options.departmentCounts) {
    let calls = 0;
    tx.employee.count.mockImplementation(async () => {
      calls += 1;
      return options.departmentCounts?.employees ?? 0;
    });
    tx.department.count.mockImplementation(async () => options.departmentCounts?.children ?? 0);
    void calls;
  }
  const tenantPrisma = { run: jest.fn((_tenantId: string, callback: (client: typeof tx) => unknown) => callback(tx)) };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const service = new OrganizationService(tenantPrisma as never, audit as never);
  return { service, tx, audit };
}

describe("OrganizationService structure", () => {
  it("lists locations with search filters and pagination", async () => {
    const { service, tx } = makeHarness();
    const result = await service.listLocations(user, { search: "cairo", page: 2, pageSize: 10, sortOrder: "asc" });
    expect(tx.location.findMany).toHaveBeenCalledWith({
      where: {
        tenantId: user.tenantId,
        OR: [
          { name: { contains: "cairo", mode: "insensitive" } },
          { code: { contains: "cairo", mode: "insensitive" } },
          { city: { contains: "cairo", mode: "insensitive" } },
        ],
      },
      orderBy: { name: "asc" },
      skip: 10,
      take: 10,
    });
    expect(result.meta).toMatchObject({ page: 2, pageSize: 10, total: 1 });
  });

  it("creates and updates locations with uppercase codes and audit history", async () => {
    const { service, tx, audit } = makeHarness();
    await service.createLocation(user, { name: "Cairo HQ", code: "cai", timezone: "Africa/Cairo" });
    expect(tx.location.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ code: "CAI", tenantId: user.tenantId }),
    });
    expect(audit.record).toHaveBeenCalledWith(tx, expect.objectContaining({ action: "location.created" }));

    await service.updateLocation(user, location.id, { name: "Cairo Office", code: "cai2" });
    expect(tx.location.update).toHaveBeenCalledWith({
      where: { id: location.id },
      data: { name: "Cairo Office", code: "CAI2" },
    });
    expect(audit.record).toHaveBeenCalledWith(tx, expect.objectContaining({ action: "location.updated" }));
  });

  it("rejects duplicate location codes and cross-tenant updates", async () => {
    const duplicate = makeHarness({ locationDuplicate: location });
    await expect(duplicate.service.createLocation(user, { name: "Other", code: "CAI", timezone: "UTC" })).rejects.toMatchObject({
      status: 409,
      response: { code: "LOCATION_CODE_TAKEN" },
    });

    const updateDuplicate = makeHarness({ locationDuplicate: { ...location, id: "loc-2" } });
    updateDuplicate.tx.location.findUnique.mockImplementation(async ({ where }: { where: { id?: string; tenantId_code?: unknown } }) => {
      if (where.tenantId_code) return { ...location, id: "loc-2" };
      return location;
    });
    await expect(updateDuplicate.service.updateLocation(user, location.id, { code: "cai" })).rejects.toMatchObject({
      status: 409,
      response: { code: "LOCATION_CODE_TAKEN" },
    });

    const crossTenant = makeHarness({ locations: { "loc-1": { ...location, tenantId: "other" } } });
    await expect(crossTenant.service.updateLocation(user, location.id, { name: "X" })).rejects.toMatchObject({
      status: 404,
      response: { code: "LOCATION_NOT_FOUND" },
    });
  });

  it("prevents deleting in-use locations and deletes unused ones", async () => {
    const inUse = makeHarness({ locationEmployeeCount: 2 });
    await expect(inUse.service.deleteLocation(user, location.id)).rejects.toMatchObject({
      status: 409,
      response: { code: "LOCATION_IN_USE" },
    });
    expect(inUse.tx.location.delete).not.toHaveBeenCalled();

    const unused = makeHarness({ locationEmployeeCount: 0 });
    await expect(unused.service.deleteLocation(user, location.id)).resolves.toEqual({ deleted: true });
    expect(unused.tx.location.delete).toHaveBeenCalledWith({ where: { id: location.id } });
    expect(unused.audit.record).toHaveBeenCalledWith(unused.tx, expect.objectContaining({ action: "location.deleted" }));
  });

  it("lists departments with employee counts", async () => {
    const { service, tx } = makeHarness();
    const result = await service.listDepartments(user, { parentId: "parent-1", search: "people", page: 1, pageSize: 20, sortOrder: "asc" });
    expect(tx.department.findMany).toHaveBeenCalledWith({
      where: {
        tenantId: user.tenantId,
        parentId: "parent-1",
        OR: [
          { name: { contains: "people", mode: "insensitive" } },
          { code: { contains: "people", mode: "insensitive" } },
        ],
      },
      orderBy: { name: "asc" },
      skip: 0,
      take: 20,
    });
    expect(tx.employee.groupBy).toHaveBeenCalledWith({
      by: ["departmentId"],
      where: { tenantId: user.tenantId, deletedAt: null, departmentId: { in: [department.id] } },
      _count: { _all: true },
    });
    expect(result.data[0]).toMatchObject({ id: department.id, employeeCount: 3 });
  });

  it("validates department parents and managers on create and update", async () => {
    const invalidParent = makeHarness({ departments: { "dept-2": { ...department, id: "dept-2", tenantId: "other" } } });
    await expect(
      invalidParent.service.createDepartment(user, { name: "Team", code: "team", parentId: "dept-2" }),
    ).rejects.toMatchObject({ status: 400, response: { code: "INVALID_PARENT" } });

    const invalidManager = makeHarness();
    await expect(
      invalidManager.service.createDepartment(user, { name: "Team", code: "team", managerEmployeeId: "missing-manager" }),
    ).rejects.toMatchObject({ status: 400, response: { code: "INVALID_MANAGER" } });

    const selfParent = makeHarness();
    await expect(
      selfParent.service.updateDepartment(user, department.id, { parentId: department.id }),
    ).rejects.toMatchObject({ status: 400, response: { code: "INVALID_PARENT" } });

    const cycle = makeHarness({
      departments: {
        "dept-1": department,
        "dept-2": { ...department, id: "dept-2", name: "Engineering", code: "ENG", parentId: "dept-1" },
      },
    });
    await expect(
      cycle.service.updateDepartment(user, department.id, { parentId: "dept-2" }),
    ).rejects.toMatchObject({ status: 400, response: { code: "DEPARTMENT_CYCLE" } });
  });

  it("creates and updates departments with uppercase codes and audit records", async () => {
    const { service, tx, audit } = makeHarness();
    await service.createDepartment(user, { name: "People Ops", code: "pops", parentId: "dept-2", managerEmployeeId: "emp-1" });
    expect(tx.department.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ code: "POPS", tenantId: user.tenantId }),
    });
    expect(audit.record).toHaveBeenCalledWith(tx, expect.objectContaining({ action: "department.created" }));

    await service.updateDepartment(user, department.id, { name: "People", code: "pops" });
    expect(tx.department.update).toHaveBeenCalledWith({
      where: { id: department.id },
      data: { name: "People", code: "POPS" },
    });
    expect(audit.record).toHaveBeenCalledWith(tx, expect.objectContaining({ action: "department.updated" }));
  });

  it("rejects duplicate department codes and missing departments", async () => {
    const duplicate = makeHarness({ departmentDuplicate: department });
    await expect(duplicate.service.createDepartment(user, { name: "Other", code: "pops" })).rejects.toMatchObject({
      status: 409,
      response: { code: "DEPARTMENT_CODE_TAKEN" },
    });

    const missing = makeHarness({ departments: {} });
    await expect(missing.service.updateDepartment(user, department.id, { name: "X" })).rejects.toMatchObject({
      status: 404,
      response: { code: "DEPARTMENT_NOT_FOUND" },
    });
  });

  it("enforces department deletion guards", async () => {
    const withEmployees = makeHarness({ departmentCounts: { employees: 1 } });
    await expect(withEmployees.service.deleteDepartment(user, department.id)).rejects.toMatchObject({
      status: 409,
      response: { code: "DEPARTMENT_IN_USE" },
    });

    const withChildren = makeHarness({ departmentCounts: { children: 1 } });
    await expect(withChildren.service.deleteDepartment(user, department.id)).rejects.toMatchObject({
      status: 409,
      response: { code: "DEPARTMENT_HAS_CHILDREN" },
    });

    const withPositions = makeHarness({ departmentCounts: { positions: 1 } });
    await expect(withPositions.service.deleteDepartment(user, department.id)).rejects.toMatchObject({
      status: 409,
      response: { code: "DEPARTMENT_HAS_POSITIONS" },
    });

    const empty = makeHarness();
    await expect(empty.service.deleteDepartment(user, department.id)).resolves.toEqual({ deleted: true });
    expect(empty.tx.department.delete).toHaveBeenCalledWith({ where: { id: department.id } });
    expect(empty.audit.record).toHaveBeenCalledWith(empty.tx, expect.objectContaining({ action: "department.deleted" }));
  });
});
