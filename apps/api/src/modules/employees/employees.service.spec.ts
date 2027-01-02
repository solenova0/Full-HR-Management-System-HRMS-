import type { AuthUser } from "../../common/decorators";
import { EmployeesService } from "./employees.service";

const user: AuthUser = {
  userId: "11111111-1111-4111-8111-111111111111",
  tenantId: "22222222-2222-4222-8222-222222222222",
  membershipId: "33333333-3333-4333-8333-333333333333",
  sessionId: "44444444-4444-4444-8444-444444444444",
  email: "hr@example.com",
  firstName: "Hana",
  lastName: "Reyes",
  roles: [],
  permissions: ["employees:manage", "employees:read"],
  dataScope: "TENANT",
  employeeId: "emp-hr",
};

const existingEmployee = {
  id: "emp-1",
  tenantId: user.tenantId,
  employeeNumber: "EMP-0001",
  firstName: "Alex",
  lastName: "Diaz",
  email: "alex@example.com",
  status: "ACTIVE",
  deletedAt: null,
  departmentId: "dept-1",
  positionId: "pos-1",
  locationId: "loc-1",
  managerEmployeeId: "mgr-1",
  workScheduleId: "schedule-1",
  employmentType: "FULL_TIME",
  hireDate: new Date("2024-01-01T00:00:00.000Z"),
  terminationDate: null,
  terminationType: null,
  terminationReason: null,
  userId: null,
};

function makeHarness(options: {
  employee?: unknown;
  existing?: unknown;
  createResult?: unknown;
  managerChain?: Record<string, string | null>;
  duplicateEmployeeNumber?: unknown;
  duplicateEmail?: unknown;
} = {}) {
  const createResult = options.createResult ?? {
    ...existingEmployee,
    employeeNumber: "EMP-9999",
    email: "new@example.com",
    hireDate: new Date("2027-01-04T00:00:00.000Z"),
  };
  const existing = options.existing === undefined ? existingEmployee : options.existing;
  const tx = {
    employee: {
      findUnique: jest.fn().mockImplementation(async ({ where }: { where: { id?: string; tenantId_employeeNumber?: { employeeNumber: string } } }) => {
        if (where.tenantId_employeeNumber) return options.duplicateEmployeeNumber ?? null;
        if (where.id && options.managerChain && where.id in options.managerChain) {
          return { id: where.id, tenantId: user.tenantId, deletedAt: null, managerEmployeeId: options.managerChain[where.id] };
        }
        if (where.id === "mgr-1") return { id: "mgr-1", tenantId: user.tenantId, deletedAt: null, managerEmployeeId: null };
        if (where.id && options.employee !== undefined) return options.employee;
        return existing;
      }),
      findFirst: jest.fn().mockResolvedValue(options.duplicateEmail ?? null),
      create: jest.fn().mockResolvedValue(createResult),
      update: jest.fn().mockImplementation(async ({ data }) => ({ ...existingEmployee, ...data })),
      findMany: jest.fn().mockResolvedValue([{ id: "mgr-1", firstName: "Morgan", lastName: "Lee", employeeNumber: "EMP-0000" }]),
      count: jest.fn().mockResolvedValue(1),
    },
    department: {
      findUnique: jest.fn().mockResolvedValue({ id: "dept-1", tenantId: user.tenantId }),
      findMany: jest.fn().mockResolvedValue([{ id: "dept-1", name: "People Ops" }]),
    },
    position: {
      findUnique: jest.fn().mockResolvedValue({ id: "pos-1", tenantId: user.tenantId }),
      findMany: jest.fn().mockResolvedValue([{ id: "pos-1", title: "Engineer" }]),
    },
    location: {
      findUnique: jest.fn().mockResolvedValue({ id: "loc-1", tenantId: user.tenantId }),
      findMany: jest.fn().mockResolvedValue([{ id: "loc-1", name: "Cairo" }]),
    },
    workSchedule: { findUnique: jest.fn().mockResolvedValue({ id: "schedule-1", tenantId: user.tenantId }) },
    employmentHistory: {
      create: jest.fn().mockResolvedValue({ id: "history-1" }),
      findMany: jest.fn().mockResolvedValue([]),
    },
    emergencyContact: {
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue(null),
      updateMany: jest.fn().mockResolvedValue({}),
      create: jest.fn().mockResolvedValue({ id: "contact-1", tenantId: user.tenantId }),
      delete: jest.fn().mockResolvedValue({}),
    },
    bankAccount: {
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue(null),
      updateMany: jest.fn().mockResolvedValue({}),
      create: jest.fn().mockResolvedValue({ id: "account-1", bankName: "Bank", accountName: "Alex", accountNumberLast4: "1234", currency: "USD", isPrimary: true }),
      delete: jest.fn().mockResolvedValue({}),
    },
  };
  const tenantPrisma = { run: jest.fn((_tenantId: string, callback: (client: typeof tx) => unknown) => callback(tx)) };
  const sequences = { next: jest.fn().mockResolvedValue("EMP-0002") };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const crypto = { encrypt: jest.fn((value: string) => `enc:${value}`), last4: jest.fn((value: string) => value.slice(-4)) };
  const access = { assertVisible: jest.fn().mockResolvedValue(undefined), visibleEmployeeIds: jest.fn().mockResolvedValue([existingEmployee.id]) };
  const planLimits = { assertCanAddEmployee: jest.fn().mockResolvedValue(undefined) };
  const onboarding = { autoCreateInstance: jest.fn().mockResolvedValue({ id: "onboarding-1" }) };
  const service = new EmployeesService(
    {} as never,
    tenantPrisma as never,
    sequences as never,
    audit as never,
    crypto as never,
    access as never,
    planLimits as never,
    onboarding as never,
  );
  return { service, tx, sequences, audit, crypto, access, planLimits, onboarding };
}

const createInput = {
  employeeNumber: "EMP-9999",
  firstName: "Alex",
  lastName: "Diaz",
  email: "alex@example.com",
  departmentId: "dept-1",
  positionId: "pos-1",
  locationId: "loc-1",
  managerEmployeeId: "mgr-1",
  workScheduleId: "schedule-1",
  employmentType: "FULL_TIME" as const,
  hireDate: "2027-01-04",
  status: "ACTIVE" as const,
};

describe("EmployeesService core", () => {
  it("creates an employee with history, onboarding, audit, and enriched summaries", async () => {
    const { service, tx, audit, onboarding, planLimits } = makeHarness();

    const result = await service.create(user, createInput);

    expect(planLimits.assertCanAddEmployee).toHaveBeenCalledWith(tx, user.tenantId);
    expect(tx.employee.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        tenantId: user.tenantId,
        employeeNumber: "EMP-9999",
        firstName: "Alex",
        lastName: "Diaz",
        hireDate: new Date("2027-01-04T00:00:00.000Z"),
        status: "ACTIVE",
      }),
    });
    expect(tx.employmentHistory.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ changeType: "HIRE", effectiveDate: new Date("2027-01-04T00:00:00.000Z") }),
    });
    expect(onboarding.autoCreateInstance).toHaveBeenCalledWith(tx, user.tenantId, expect.any(Object), "employee.create");
    expect(audit.record).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ action: "employee.created", after: expect.objectContaining({ onboardingId: "onboarding-1" }) }),
    );
    expect(result).toMatchObject({
      onboarding: { id: "onboarding-1" },
      department: { id: "dept-1", name: "People Ops" },
      position: { id: "pos-1", title: "Engineer" },
      location: { id: "loc-1", name: "Cairo" },
      manager: { id: "mgr-1" },
    });
  });

  it("allocates the next employee number when omitted", async () => {
    const { service, tx, sequences } = makeHarness();
    await service.create(user, { ...createInput, employeeNumber: undefined });
    expect(sequences.next).toHaveBeenCalledWith(tx, user.tenantId, "employee", "EMP-", 4);
    expect(tx.employee.create).toHaveBeenCalledWith({ data: expect.objectContaining({ employeeNumber: "EMP-0002" }) });
  });

  it("rejects duplicate numbers, duplicate emails, and invalid references", async () => {
    const duplicateNumber = makeHarness({ duplicateEmployeeNumber: existingEmployee });
    await expect(duplicateNumber.service.create(user, createInput)).rejects.toMatchObject({
      status: 409,
      response: { code: "EMPLOYEE_NUMBER_TAKEN" },
    });

    const duplicateEmail = makeHarness({ duplicateEmail: existingEmployee });
    await expect(duplicateEmail.service.create(user, createInput)).rejects.toMatchObject({
      status: 409,
      response: { code: "EMPLOYEE_EMAIL_TAKEN" },
    });

    const invalidDepartment = makeHarness();
    invalidDepartment.tx.department.findUnique.mockResolvedValueOnce({ id: "dept-1", tenantId: "other" });
    await expect(invalidDepartment.service.create(user, createInput)).rejects.toMatchObject({
      status: 400,
      response: { code: "INVALID_DEPARTMENT" },
    });

    const invalidPosition = makeHarness();
    invalidPosition.tx.position.findUnique.mockResolvedValueOnce(null);
    await expect(invalidPosition.service.create(user, createInput)).rejects.toMatchObject({
      status: 400,
      response: { code: "INVALID_POSITION" },
    });

    const invalidLocation = makeHarness();
    invalidLocation.tx.location.findUnique.mockResolvedValueOnce({ id: "loc-1", tenantId: "other" });
    await expect(invalidLocation.service.create(user, createInput)).rejects.toMatchObject({
      status: 400,
      response: { code: "INVALID_LOCATION" },
    });

    const invalidSchedule = makeHarness();
    invalidSchedule.tx.workSchedule.findUnique.mockResolvedValueOnce(null);
    await expect(invalidSchedule.service.create(user, createInput)).rejects.toMatchObject({
      status: 400,
      response: { code: "INVALID_SCHEDULE" },
    });

    const invalidManager = makeHarness({ managerChain: {} });
    invalidManager.tx.employee.findUnique.mockImplementation(async ({ where }: { where: { id: string } }) => {
      if (where.id === "mgr-1") return { id: "mgr-1", tenantId: "other", deletedAt: null };
      return null;
    });
    await expect(invalidManager.service.create(user, createInput)).rejects.toMatchObject({
      status: 400,
      response: { code: "INVALID_MANAGER" },
    });
  });

  it("rejects self-management and reporting-line cycles", async () => {
    const selfManager = makeHarness();
    await expect(
      selfManager.service.update(user, existingEmployee.id, { managerEmployeeId: existingEmployee.id }),
    ).rejects.toMatchObject({ status: 400, response: { code: "INVALID_MANAGER" } });

    const cycle = makeHarness({
      managerChain: { "mgr-1": "emp-1" },
    });
    cycle.tx.employee.findUnique.mockImplementation(async ({ where }: { where: { id: string } }) => {
      if (where.id === existingEmployee.id) return existingEmployee;
      if (where.id === "mgr-1") return { id: "mgr-1", tenantId: user.tenantId, deletedAt: null, managerEmployeeId: "emp-1" };
      return null;
    });
    await expect(
      cycle.service.update(user, existingEmployee.id, { managerEmployeeId: "mgr-1" }),
    ).rejects.toMatchObject({ status: 400, response: { code: "MANAGER_CYCLE" } });
  });

  it("updates structural fields, records history, and auto-fills termination metadata", async () => {
    const { service, tx, audit } = makeHarness();

    const result = await service.update(user, existingEmployee.id, {
      departmentId: "dept-2",
      status: "TERMINATED",
      firstName: "Alexander",
    });

    expect(tx.employee.update).toHaveBeenCalledWith({
      where: { id: existingEmployee.id },
      data: expect.objectContaining({
        firstName: "Alexander",
        status: "TERMINATED",
        departmentId: "dept-2",
        terminationDate: expect.any(Date),
        terminationType: "OTHER",
        terminationReason: "Updated via employee record",
      }),
    });
    expect(tx.employmentHistory.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        changeType: "STATUS_CHANGE",
        note: "Changed: department, status",
      }),
    });
    expect(audit.record).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ action: "employee.updated", before: expect.objectContaining({ firstName: "Alex" }) }),
    );
    expect(result).toMatchObject({ firstName: "Alexander", status: "TERMINATED" });
  });

  it("rejects missing, archived, and duplicate updates", async () => {
    const missing = makeHarness({ existing: null });
    await expect(missing.service.update(user, existingEmployee.id, { firstName: "X" })).rejects.toMatchObject({
      status: 404,
      response: { code: "EMPLOYEE_NOT_FOUND" },
    });

    const duplicateNumber = makeHarness({ duplicateEmployeeNumber: { id: "emp-9" } });
    duplicateNumber.tx.employee.findUnique.mockImplementation(async ({ where }: { where: { id?: string; tenantId_employeeNumber?: unknown } }) => {
      if (where.tenantId_employeeNumber) return { id: "emp-9" };
      return existingEmployee;
    });
    await expect(duplicateNumber.service.update(user, existingEmployee.id, { employeeNumber: "EMP-0009" })).rejects.toMatchObject({
      status: 409,
      response: { code: "EMPLOYEE_NUMBER_TAKEN" },
    });

    const duplicateEmail = makeHarness({ duplicateEmail: { id: "emp-9" } });
    await expect(duplicateEmail.service.update(user, existingEmployee.id, { email: "taken@example.com" })).rejects.toMatchObject({
      status: 409,
      response: { code: "EMPLOYEE_EMAIL_TAKEN" },
    });
  });

  it("lists scoped employees with filters and sorting", async () => {
    const { service, tx, access } = makeHarness();
    const result = await service.list(
      { ...user, dataScope: "TEAM" },
      { page: 2, pageSize: 10, sortOrder: "desc", search: "alex", status: "ACTIVE", departmentId: "dept-1" },
    );

    expect(access.visibleEmployeeIds).toHaveBeenCalledWith(tx, expect.objectContaining({ dataScope: "TEAM" }));
    expect(tx.employee.findMany).toHaveBeenCalledWith({
      where: {
        tenantId: user.tenantId,
        deletedAt: null,
        id: { in: [existingEmployee.id] },
        status: "ACTIVE",
        departmentId: "dept-1",
        OR: [
          { firstName: { contains: "alex", mode: "insensitive" } },
          { lastName: { contains: "alex", mode: "insensitive" } },
          { email: { contains: "alex", mode: "insensitive" } },
          { employeeNumber: { contains: "alex", mode: "insensitive" } },
        ],
      },
      orderBy: [{ firstName: "desc" }, { id: "asc" }],
      skip: 10,
      take: 10,
    });
    expect(result.meta).toMatchObject({ page: 2, pageSize: 10, total: 1 });
  });

  it("returns employee details with sensitive accounts masked and honors self access", async () => {
    const { service, tx, access } = makeHarness();
    const detail = await service.getById(user, existingEmployee.id);
    expect(access.assertVisible).toHaveBeenCalledWith(tx, user, existingEmployee.id);
    expect(detail).toMatchObject({ id: existingEmployee.id, emergencyContacts: [], bankAccounts: [], employmentHistory: [] });

    const self = makeHarness();
    await expect(self.service.getMe({ ...user, employeeId: existingEmployee.id })).resolves.toMatchObject({ id: existingEmployee.id });
    expect(self.access.assertVisible).not.toHaveBeenCalled();
    await expect(self.service.getMe({ ...user, employeeId: null })).rejects.toMatchObject({
      status: 404,
      response: { code: "EMPLOYEE_PROFILE_NOT_FOUND" },
    });
  });

  it("records employment changes with reference validation and audit", async () => {
    const { service, tx, audit } = makeHarness();

    const result = await service.changeEmployment(user, existingEmployee.id, {
      changeType: "TRANSFER",
      effectiveDate: "2027-02-01",
      departmentId: "dept-2",
      locationId: "loc-2",
      note: "Office move",
    });

    expect(tx.employee.update).toHaveBeenCalledWith({
      where: { id: existingEmployee.id },
      data: { departmentId: "dept-2", locationId: "loc-2" },
    });
    expect(tx.employmentHistory.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        changeType: "TRANSFER",
        effectiveDate: new Date("2027-02-01T00:00:00.000Z"),
        note: "Office move",
      }),
    });
    expect(audit.record).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ action: "employee.employment_changed", after: expect.objectContaining({ historyId: "history-1" }) }),
    );
    expect(result).toMatchObject({ history: { id: "history-1" } });
  });
});
