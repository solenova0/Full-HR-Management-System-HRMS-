import type { AuthUser } from "../../common/decorators";
import { SettingsService } from "./settings.service";

const user: AuthUser = {
  userId: "11111111-1111-4111-8111-111111111111",
  tenantId: "22222222-2222-4222-8222-222222222222",
  membershipId: "33333333-3333-4333-8333-333333333333",
  sessionId: "44444444-4444-4444-8444-444444444444",
  email: "owner@example.com",
  firstName: "Owner",
  lastName: "User",
  roles: [],
  permissions: ["settings:read", "settings:manage"],
  dataScope: "TENANT",
  employeeId: null,
};

const updatedAt = new Date("2027-01-01T09:00:00.000Z");

function makeTenant(overrides: Record<string, unknown> = {}) {
  return {
    id: user.tenantId,
    name: "Acme",
    slug: "acme",
    status: "ACTIVE",
    timezone: "Africa/Cairo",
    currency: "EGP",
    locale: "en-EG",
    deletedAt: null,
    ...overrides,
  };
}

function makeSettings(overrides: Record<string, unknown> = {}) {
  return {
    id: "settings-1",
    tenantId: user.tenantId,
    weekStartDay: 1,
    fiscalYearStartMonth: 1,
    dateFormat: "YYYY-MM-DD",
    features: { leave: true, payroll: true },
    branding: { primaryColor: "#111111", logoUrl: null },
    updatedAt,
    ...overrides,
  };
}

function makeHarness(tenant: ReturnType<typeof makeTenant> | null = makeTenant(), settings: ReturnType<typeof makeSettings> | null = makeSettings()) {
  const tx = {
    tenant: {
      findUnique: jest.fn().mockResolvedValue(tenant),
      update: jest.fn().mockImplementation(async ({ data }) => ({ ...(tenant ?? makeTenant()), ...data })),
    },
    tenantSettings: {
      findUnique: jest.fn().mockResolvedValue(settings),
      create: jest.fn().mockImplementation(async ({ data }) => ({
        id: "settings-created",
        weekStartDay: 1,
        fiscalYearStartMonth: 1,
        dateFormat: "YYYY-MM-DD",
        features: {},
        branding: {},
        updatedAt,
        ...data,
      })),
      update: jest.fn().mockImplementation(async ({ data }) => ({ ...(settings ?? makeSettings()), ...data })),
    },
  };
  const tenantPrisma = {
    run: jest.fn((_tenantId: string, callback: (client: typeof tx) => unknown) => callback(tx)),
  };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const service = new SettingsService(tenantPrisma as never, audit as never);
  return { service, tx, audit };
}

describe("SettingsService", () => {
  it("returns workspace profile with existing settings", async () => {
    const { service } = makeHarness();
    await expect(service.get(user)).resolves.toMatchObject({
      tenantId: user.tenantId,
      companyName: "Acme",
      slug: "acme",
      timezone: "Africa/Cairo",
      currency: "EGP",
      weekStartDay: 1,
      features: { leave: true, payroll: true },
    });
  });

  it("creates default settings when none exist", async () => {
    const { service, tx } = makeHarness(makeTenant(), null);
    const result = await service.get(user);
    expect(tx.tenantSettings.create).toHaveBeenCalledWith({ data: { tenantId: user.tenantId } });
    expect(result.features).toEqual({});
    expect(result.branding).toEqual({});
  });

  it("rejects missing or deleted workspaces", async () => {
    const { service } = makeHarness(null);
    await expect(service.get(user)).rejects.toMatchObject({ status: 404 });
    const { service: deletedService } = makeHarness(makeTenant({ deletedAt: new Date() }));
    await expect(deletedService.get(user)).rejects.toMatchObject({ status: 404 });
  });

  it("merges partial features and branding and normalizes currency on update", async () => {
    const { service, tx, audit } = makeHarness();
    const result = await service.update(user, {
      companyName: "Acme Holdings",
      currency: "usd",
      features: { payroll: false, reports: true },
      branding: { primaryColor: "#333333" },
    });
    expect(tx.tenant.update).toHaveBeenCalledWith({
      where: { id: user.tenantId },
      data: { name: "Acme Holdings", currency: "USD" },
    });
    expect(tx.tenantSettings.update).toHaveBeenCalledWith({
      where: { tenantId: user.tenantId },
      data: {
        features: { leave: true, payroll: false, reports: true },
        branding: { primaryColor: "#333333", logoUrl: null },
      },
    });
    expect(result).toMatchObject({
      companyName: "Acme Holdings",
      currency: "USD",
      features: { leave: true, payroll: false, reports: true },
      branding: { primaryColor: "#333333", logoUrl: null },
    });
    expect(audit.record).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        action: "settings.updated",
        entityType: "TenantSettings",
        before: expect.objectContaining({ companyName: "Acme", currency: "EGP" }),
        after: expect.objectContaining({ companyName: "Acme Holdings", currency: "USD" }),
      }),
    );
  });

  it("leaves unspecified fields and fixed metadata untouched", async () => {
    const { service, tx } = makeHarness();
    const result = await service.update(user, { weekStartDay: 0 });
    expect(tx.tenant.update).toHaveBeenCalledWith({ where: { id: user.tenantId }, data: {} });
    expect(tx.tenantSettings.update).toHaveBeenCalledWith({
      where: { tenantId: user.tenantId },
      data: { weekStartDay: 0 },
    });
    expect(result.features).toEqual({ leave: true, payroll: true });
    expect(result.branding).toEqual({ primaryColor: "#111111", logoUrl: null });
  });
});
