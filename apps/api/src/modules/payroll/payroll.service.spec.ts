import { HttpException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { AuthUser } from "../../common/decorators";
import { PayrollService } from "./payroll.service";

const user: AuthUser = {
  userId: "11111111-1111-4111-8111-111111111111",
  tenantId: "22222222-2222-4222-8222-222222222222",
  membershipId: "33333333-3333-4333-8333-333333333333",
  sessionId: "44444444-4444-4444-8444-444444444444",
  email: "payroll@example.com",
  firstName: "Pat",
  lastName: "Lee",
  roles: [{ id: "55555555-5555-4555-8555-555555555555", slug: "payroll_officer", name: "Payroll Officer", dataScope: "TENANT" }],
  permissions: ["payroll:read_all", "payroll:manage", "onboarding:read"],
  dataScope: "TENANT",
  employeeId: null,
};

const run = {
  id: "66666666-6666-4666-8666-666666666666",
  tenantId: user.tenantId,
  periodId: "77777777-7777-4777-8777-777777777777",
  name: "December 2026",
  status: "CALCULATED",
};
const employee = {
  id: "88888888-8888-4888-8888-888888888888",
  tenantId: user.tenantId,
  deletedAt: null,
};
const offboardingId = "99999999-9999-4999-8999-999999999999";
const adjustment = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  tenantId: user.tenantId,
  payrollRunId: run.id,
  employeeId: employee.id,
  componentId: null,
  offboardingId,
  description: "Final leave payout",
  amount: new Prisma.Decimal("500.00"),
  kind: "ADDITION",
  reason: "Unused annual leave",
  createdByUserId: user.userId,
  createdAt: new Date("2026-12-10T00:00:00.000Z"),
};

function makeHarness(runRow: Record<string, unknown> | null = run) {
  const tx = {
    payrollRun: {
      findUnique: jest.fn().mockResolvedValue(runRow),
      update: jest.fn().mockResolvedValue({ ...run, status: "DRAFT" }),
    },
    employee: { findUnique: jest.fn().mockResolvedValue(employee) },
    salaryComponent: { findUnique: jest.fn() },
    payrollAdjustment: {
      create: jest.fn().mockResolvedValue(adjustment),
      findUnique: jest.fn().mockResolvedValue(adjustment),
      delete: jest.fn().mockResolvedValue(adjustment),
    },
    payrollRunLine: { deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
    payrollRunEmployee: { deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
  };
  const tenantPrisma = { run: jest.fn((_tenantId: string, callback: (client: typeof tx) => unknown) => callback(tx)) };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const service = new PayrollService(
    tenantPrisma as never,
    audit as never,
    { assertVisible: jest.fn() } as never,
    {} as never,
    {} as never,
  );
  return { service, tx, audit };
}

describe("PayrollService offboarding adjustment integration", () => {
  it("creates a linked adjustment, resets a calculated run, and audits the source", async () => {
    const { service, tx, audit } = makeHarness();

    const result = await service.createAdjustmentInTransaction(
      tx as never,
      user,
      run.id,
      {
        employeeId: employee.id,
        componentId: null,
        description: "Final leave payout",
        amount: "500",
        kind: "ADDITION",
        reason: "Unused annual leave",
      },
      { offboardingId },
    );

    expect(result.offboardingId).toBe(offboardingId);
    expect(tx.payrollAdjustment.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        tenantId: user.tenantId,
        payrollRunId: run.id,
        employeeId: employee.id,
        componentId: null,
        offboardingId,
        description: "Final leave payout",
        amount: "500.00",
        kind: "ADDITION",
        reason: "Unused annual leave",
        createdByUserId: user.userId,
      }),
    });
    expect(tx.payrollRunLine.deleteMany).toHaveBeenCalledWith({ where: { tenantId: user.tenantId, payrollRunId: run.id } });
    expect(tx.payrollRunEmployee.deleteMany).toHaveBeenCalledWith({ where: { tenantId: user.tenantId, payrollRunId: run.id } });
    expect(tx.payrollRun.update).toHaveBeenCalledWith({
      where: { id: run.id },
      data: expect.objectContaining({
        status: "DRAFT",
        calculatedAt: null,
        totalGross: "0",
        totalDeductions: "0",
        totalNet: "0",
        totalEmployerCost: "0",
      }),
    });
    expect(audit.record).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        action: "payroll_adjustment.created",
        entityType: "PayrollAdjustment",
        entityId: adjustment.id,
        after: expect.objectContaining({
          payrollRunId: run.id,
          employeeId: employee.id,
          offboardingId,
          description: "Final leave payout",
        }),
        metadata: { offboardingId },
      }),
    );
  });

  it("keeps normal adjustments unlinked and does not reset draft runs", async () => {
    const { service, tx } = makeHarness({ ...run, status: "DRAFT" });

    await service.createAdjustmentInTransaction(tx as never, user, run.id, {
      employeeId: employee.id,
      componentId: null,
      description: "Quarterly bonus",
      amount: "100",
      kind: "ADDITION",
      reason: "Performance bonus",
    });

    expect(tx.payrollAdjustment.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ offboardingId: null, amount: "100.00" }),
    });
    expect(tx.payrollRun.update).not.toHaveBeenCalled();
  });

  it("deletes a linked adjustment and audits its offboarding source", async () => {
    const { service, tx, audit } = makeHarness({ ...run, status: "DRAFT" });

    const result = await service.deleteAdjustmentInTransaction(
      tx as never,
      user,
      run.id,
      adjustment.id,
      { offboardingId },
    );

    expect(result).toEqual({ deleted: true });
    expect(tx.payrollAdjustment.delete).toHaveBeenCalledWith({ where: { id: adjustment.id } });
    expect(audit.record).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        action: "payroll_adjustment.deleted",
        entityId: adjustment.id,
        before: expect.objectContaining({ offboardingId, description: "Final leave payout" }),
        metadata: { offboardingId },
      }),
    );
  });

  it("rejects deleting a linked adjustment when the payroll run is locked", async () => {
    const { service, tx } = makeHarness({ ...run, status: "APPROVED" });

    await expect(
      service.deleteAdjustmentInTransaction(tx as never, user, run.id, adjustment.id, { offboardingId }),
    ).rejects.toMatchObject({ status: 409 });
    await expect(
      service.deleteAdjustmentInTransaction(tx as never, user, run.id, adjustment.id, { offboardingId }),
    ).rejects.toBeInstanceOf(HttpException);
    expect(tx.payrollAdjustment.delete).not.toHaveBeenCalled();
  });

  it("rejects deleting an adjustment that does not belong to the offboarding source", async () => {
    const { service, tx } = makeHarness({ ...run, status: "DRAFT" });

    await expect(
      service.deleteAdjustmentInTransaction(tx as never, user, run.id, adjustment.id, {
        offboardingId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      }),
    ).rejects.toMatchObject({ status: 404 });
    expect(tx.payrollAdjustment.delete).not.toHaveBeenCalled();
  });
});
