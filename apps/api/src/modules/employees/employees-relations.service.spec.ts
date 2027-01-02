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

const employee = {
  id: "emp-1",
  tenantId: user.tenantId,
  employeeNumber: "EMP-0001",
  firstName: "Alex",
  lastName: "Diaz",
  status: "ACTIVE",
  deletedAt: null,
  departmentId: null,
  positionId: null,
  locationId: null,
  managerEmployeeId: null,
  hireDate: new Date("2024-01-01T00:00:00.000Z"),
  terminationDate: null,
  terminationType: null,
  terminationReason: null,
  userId: "user-1",
};

function makeHarness(options: { employee?: unknown; contact?: unknown; account?: unknown } = {}) {
  const employeeRow = options.employee === undefined ? employee : options.employee;
  const contact = options.contact === undefined
    ? { id: "contact-1", tenantId: user.tenantId, employeeId: employee.id, name: "Jordan", relationship: "Sibling", phone: "555-0100", isPrimary: true }
    : options.contact;
  const account = options.account === undefined
    ? { id: "account-1", tenantId: user.tenantId, employeeId: employee.id, bankName: "First Bank", accountName: "Alex Diaz", accountNumberLast4: "4567", currency: "USD", isPrimary: true }
    : options.account;
  const tx = {
    employee: {
      findUnique: jest.fn().mockResolvedValue(employeeRow),
      findMany: jest.fn().mockResolvedValue([]),
      update: jest.fn().mockImplementation(async ({ data }) => ({ ...employee, ...data })),
    },
    employmentHistory: { create: jest.fn().mockResolvedValue({ id: "history-1" }) },
    membership: {
      findUnique: jest.fn().mockResolvedValue({ id: "membership-1", status: "ACTIVE" }),
      update: jest.fn().mockResolvedValue({}),
    },
    session: {
      findMany: jest.fn().mockResolvedValue([{ id: "session-1" }, { id: "session-2" }]),
      updateMany: jest.fn().mockResolvedValue({ count: 2 }),
    },
    refreshToken: { updateMany: jest.fn().mockResolvedValue({ count: 2 }) },
    emergencyContact: {
      findUnique: jest.fn().mockResolvedValue(contact),
      updateMany: jest.fn().mockResolvedValue({}),
      create: jest.fn().mockResolvedValue(contact),
      delete: jest.fn().mockResolvedValue({}),
    },
    bankAccount: {
      findUnique: jest.fn().mockResolvedValue(account),
      findMany: jest.fn().mockResolvedValue([account]),
      updateMany: jest.fn().mockResolvedValue({}),
      create: jest.fn().mockResolvedValue(account),
      delete: jest.fn().mockResolvedValue({}),
    },
    department: { findUnique: jest.fn(), findMany: jest.fn().mockResolvedValue([]) },
    position: { findUnique: jest.fn(), findMany: jest.fn().mockResolvedValue([]) },
    location: { findUnique: jest.fn(), findMany: jest.fn().mockResolvedValue([]) },
    workSchedule: { findUnique: jest.fn() },
  };
  const tenantPrisma = { run: jest.fn((_tenantId: string, callback: (client: typeof tx) => unknown) => callback(tx)) };
  const sequences = { next: jest.fn() };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const crypto = {
    encrypt: jest.fn((value: string) => `encrypted:${value}`),
    last4: jest.fn((value: string) => value.slice(-4)),
  };
  const access = { assertVisible: jest.fn().mockResolvedValue(undefined), visibleEmployeeIds: jest.fn().mockResolvedValue([employee.id]) };
  const planLimits = { assertCanAddEmployee: jest.fn() };
  const onboarding = { autoCreateInstance: jest.fn() };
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
  return { service, tx, audit, crypto, access };
}

describe("EmployeesService lifecycle and sensitive records", () => {
  it("archives an employee with termination defaults and history", async () => {
    const { service, tx, audit } = makeHarness();
    const now = new Date("2027-01-02T10:00:00.000Z");
    jest.useFakeTimers();
    jest.setSystemTime(now);
    try {
      await expect(service.archive(user, employee.id)).resolves.toEqual({ archived: true });
    } finally {
      jest.useRealTimers();
    }

    expect(tx.employee.update).toHaveBeenCalledWith({
      where: { id: employee.id },
      data: {
        deletedAt: now,
        status: "TERMINATED",
        terminationDate: now,
        terminationType: "OTHER",
        terminationReason: "Archived",
      },
    });
    expect(tx.employmentHistory.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ changeType: "TERMINATION", effectiveDate: new Date("2027-01-02T00:00:00.000Z") }),
    });
    expect(audit.record).toHaveBeenCalledWith(tx, expect.objectContaining({ action: "employee.archived" }));
  });

  it("terminates an employee and suspends active membership sessions", async () => {
    const { service, tx, audit } = makeHarness();

    const result = await service.terminate(user, employee.id, {
      terminationDate: "2027-02-01",
      terminationType: "RESIGNATION",
      reason: "New opportunity",
    });

    expect(tx.employee.update).toHaveBeenCalledWith({
      where: { id: employee.id },
      data: {
        status: "TERMINATED",
        terminationDate: new Date("2027-02-01T00:00:00.000Z"),
        terminationType: "RESIGNATION",
        terminationReason: "New opportunity",
      },
    });
    expect(tx.membership.update).toHaveBeenCalledWith({
      where: { id: "membership-1" },
      data: { status: "SUSPENDED" },
    });
    expect(tx.session.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ["session-1", "session-2"] } },
      data: { revokedAt: expect.any(Date) },
    });
    expect(tx.refreshToken.updateMany).toHaveBeenCalledWith({
      where: { sessionId: { in: ["session-1", "session-2"] }, revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
    expect(audit.record).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ action: "employee.terminated", after: expect.objectContaining({ terminationType: "RESIGNATION" }) }),
    );
    expect(result).toMatchObject({ status: "TERMINATED" });
  });

  it("validates termination state and dates before changing records", async () => {
    const missing = makeHarness({ employee: null });
    await expect(
      missing.service.terminate(user, employee.id, { terminationDate: "2027-02-01", terminationType: "OTHER", reason: "Reason" }),
    ).rejects.toMatchObject({ status: 404, response: { code: "EMPLOYEE_NOT_FOUND" } });

    const already = makeHarness({ employee: { ...employee, status: "TERMINATED" } });
    await expect(
      already.service.terminate(user, employee.id, { terminationDate: "2027-02-01", terminationType: "OTHER", reason: "Reason" }),
    ).rejects.toMatchObject({ status: 409, response: { code: "ALREADY_TERMINATED" } });

    const tooEarly = makeHarness();
    await expect(
      tooEarly.service.terminate(user, employee.id, { terminationDate: "2023-01-01", terminationType: "OTHER", reason: "Reason" }),
    ).rejects.toMatchObject({ status: 400, response: { code: "INVALID_TERMINATION_DATE" } });
  });

  it("adds a primary emergency contact and clears the previous primary", async () => {
    const { service, tx, audit } = makeHarness();

    const contact = await service.addEmergencyContact(user, employee.id, {
      name: "Jordan",
      relationship: "Sibling",
      phone: "555-0100",
      email: "jordan@example.com",
      isPrimary: true,
    });

    expect(tx.emergencyContact.updateMany).toHaveBeenCalledWith({ where: { employeeId: employee.id }, data: { isPrimary: false } });
    expect(tx.emergencyContact.create).toHaveBeenCalledWith({
      data: {
        tenantId: user.tenantId,
        employeeId: employee.id,
        name: "Jordan",
        relationship: "Sibling",
        phone: "555-0100",
        email: "jordan@example.com",
        isPrimary: true,
      },
    });
    expect(audit.record).toHaveBeenCalledWith(tx, expect.objectContaining({ action: "employee.emergency_contact_added" }));
    expect(contact).toMatchObject({ id: "contact-1" });
  });

  it("rejects cross-tenant contact deletion and handles missing contacts", async () => {
    const { service, tx, audit } = makeHarness();
    await expect(service.deleteEmergencyContact(user, employee.id, "contact-1")).resolves.toEqual({ deleted: true });
    expect(tx.emergencyContact.delete).toHaveBeenCalledWith({ where: { id: "contact-1" } });
    expect(audit.record).toHaveBeenCalledWith(tx, expect.objectContaining({ action: "employee.emergency_contact_deleted" }));

    const crossTenant = makeHarness({ contact: { id: "contact-1", tenantId: "other", employeeId: employee.id, name: "Jordan" } });
    await expect(crossTenant.service.deleteEmergencyContact(user, employee.id, "contact-1")).rejects.toMatchObject({
      status: 404,
      response: { code: "CONTACT_NOT_FOUND" },
    });

    const wrongEmployee = makeHarness({ contact: { id: "contact-1", tenantId: user.tenantId, employeeId: "emp-2", name: "Jordan" } });
    await expect(wrongEmployee.service.deleteEmergencyContact(user, employee.id, "contact-1")).rejects.toMatchObject({
      status: 404,
    });
  });

  it("encrypts bank account numbers, exposes only last4, and promotes primary accounts", async () => {
    const { service, tx, crypto, audit } = makeHarness();

    const account = await service.addBankAccount(user, employee.id, {
      bankName: "First Bank",
      accountName: "Alex Diaz",
      accountNumber: "1234567890",
      routingNumber: "021000021",
      iban: "EG380019000500000000263180002",
      currency: "usd",
      isPrimary: true,
    });

    expect(crypto.encrypt).toHaveBeenCalledWith("1234567890");
    expect(crypto.encrypt).toHaveBeenCalledWith("021000021");
    expect(crypto.encrypt).toHaveBeenCalledWith("EG380019000500000000263180002");
    expect(crypto.last4).toHaveBeenCalledWith("1234567890");
    expect(tx.bankAccount.updateMany).toHaveBeenCalledWith({ where: { employeeId: employee.id }, data: { isPrimary: false } });
    expect(tx.bankAccount.create).toHaveBeenCalledWith({
      data: {
        tenantId: user.tenantId,
        employeeId: employee.id,
        bankName: "First Bank",
        accountName: "Alex Diaz",
        accountNumberEncrypted: "encrypted:1234567890",
        accountNumberLast4: "7890",
        routingNumberEncrypted: "encrypted:021000021",
        ibanEncrypted: "encrypted:EG380019000500000000263180002",
        currency: "USD",
        isPrimary: true,
      },
      select: { id: true, bankName: true, accountName: true, accountNumberLast4: true, currency: true, isPrimary: true, createdAt: true },
    });
    expect(audit.record).toHaveBeenCalledWith(tx, expect.objectContaining({ action: "employee.bank_account_added" }));
    expect(account).toMatchObject({ accountNumberLast4: "4567" });
  });

  it("lists and deletes bank accounts with tenant and visibility checks", async () => {
    const { service, tx, audit, access } = makeHarness();

    await service.listBankAccounts(user, employee.id);
    expect(access.assertVisible).toHaveBeenCalledWith(tx, user, employee.id);
    expect(tx.bankAccount.findMany).toHaveBeenCalledWith({
      where: { tenantId: user.tenantId, employeeId: employee.id },
      orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }],
      select: { id: true, bankName: true, accountName: true, accountNumberLast4: true, currency: true, isPrimary: true, createdAt: true },
    });

    await expect(service.deleteBankAccount(user, employee.id, "account-1")).resolves.toEqual({ deleted: true });
    expect(tx.bankAccount.delete).toHaveBeenCalledWith({ where: { id: "account-1" } });
    expect(audit.record).toHaveBeenCalledWith(tx, expect.objectContaining({ action: "employee.bank_account_deleted" }));

    const crossTenant = makeHarness({ account: { id: "account-1", tenantId: "other", employeeId: employee.id } });
    await expect(crossTenant.service.deleteBankAccount(user, employee.id, "account-1")).rejects.toMatchObject({
      status: 404,
      response: { code: "BANK_ACCOUNT_NOT_FOUND" },
    });

    const missingEmployee = makeHarness({ employee: null });
    await expect(missingEmployee.service.listBankAccounts(user, employee.id)).rejects.toMatchObject({
      status: 404,
      response: { code: "EMPLOYEE_NOT_FOUND" },
    });
  });
});
