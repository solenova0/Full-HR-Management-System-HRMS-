import { HttpException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type { AuthUser } from "../../common/decorators";
import { OffboardingService } from "./offboarding.service";

const user: AuthUser = {
  userId: "11111111-1111-4111-8111-111111111111",
  tenantId: "22222222-2222-4222-8222-222222222222",
  membershipId: "33333333-3333-4333-8333-333333333333",
  sessionId: "44444444-4444-4444-8444-444444444444",
  email: "hr@example.com",
  firstName: "Hana",
  lastName: "Reyes",
  roles: [{ id: "55555555-5555-4555-8555-555555555555", slug: "hr", name: "HR", dataScope: "TENANT" }],
  permissions: ["onboarding:read", "onboarding:manage"],
  dataScope: "TENANT",
  employeeId: null,
};

const instance = {
  id: "66666666-6666-4666-8666-666666666666",
  tenantId: user.tenantId,
  employeeId: "77777777-7777-4777-8777-777777777777",
  lastWorkingDate: new Date("2026-12-31T00:00:00.000Z"),
  reason: "RESIGNATION",
  status: "IN_PROGRESS",
  completedAt: null,
  createdAt: new Date("2026-12-01T00:00:00.000Z"),
  updatedAt: new Date("2026-12-01T00:00:00.000Z"),
};

const employee = {
  id: instance.employeeId,
  employeeNumber: "EMP-001",
  firstName: "Alex",
  lastName: "Diaz",
  email: "alex@example.com",
  status: "ACTIVE",
  departmentId: null,
  positionId: null,
  locationId: null,
  hireDate: new Date("2024-01-01T00:00:00.000Z"),
  terminationDate: null,
};

function makeHarness(options: {
  instance?: typeof instance | null;
  existing?: Record<string, unknown> | null;
} = {}) {
  const instanceRow = options.instance === undefined ? instance : options.instance;
  const existing = options.existing ?? null;
  const saved = {
    id: "88888888-8888-4888-8888-888888888888",
    tenantId: user.tenantId,
    offboardingId: instance.id,
    conductedByUserId: user.userId,
    interviewDate: new Date("2026-12-20T00:00:00.000Z"),
    responses: { reasonForLeaving: "New role", whatWentWell: "Team" },
    overallFeedback: "Great contributor",
    rehireEligible: true,
    createdAt: new Date("2026-12-20T00:00:00.000Z"),
    updatedAt: new Date("2026-12-20T00:00:00.000Z"),
  };
  const tx = {
    offboardingInstance: { findUnique: jest.fn().mockResolvedValue(instanceRow) },
    exitInterview: {
      findUnique: jest.fn().mockResolvedValueOnce(existing).mockResolvedValue(saved),
      upsert: jest.fn().mockResolvedValue(saved),
    },
    employee: { findUnique: jest.fn().mockResolvedValue(employee) },
    offboardingTask: { findMany: jest.fn().mockResolvedValue([{ status: "COMPLETED" }]) },
    user: { findUnique: jest.fn().mockResolvedValue({ id: user.userId, firstName: "Hana", lastName: "Reyes", email: user.email }) },
  };
  const tenantPrisma = { run: jest.fn((_tenantId: string, callback: (client: typeof tx) => unknown) => callback(tx)) };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const access = { assertVisible: jest.fn().mockResolvedValue(undefined) };
  const outbox = { emit: jest.fn().mockResolvedValue(undefined) };
  const payroll = {
    createAdjustmentInTransaction: jest.fn().mockResolvedValue({}),
    deleteAdjustmentInTransaction: jest.fn().mockResolvedValue({ deleted: true }),
  };
  const service = new OffboardingService(
    tenantPrisma as never,
    audit as never,
    access as never,
    outbox as never,
    payroll as never,
  );
  return { service, tx, tenantPrisma, audit, access, payroll };
}

async function expectHttpError(promise: Promise<unknown>, status: number, code: string): Promise<void> {
  try {
    await promise;
    throw new Error("Expected HTTP error");
  } catch (error) {
    expect(error).toBeInstanceOf(HttpException);
    expect((error as HttpException).getStatus()).toBe(status);
    expect((error as HttpException).getResponse()).toMatchObject({ code });
  }
}

describe("OffboardingService exit interviews", () => {
  const input = {
    interviewDate: "2026-12-20",
    responses: { reasonForLeaving: "New role", whatWentWell: "Team" },
    overallFeedback: "Great contributor",
    rehireEligible: true,
  };

  it("records an exit interview, audits it, and returns the detail with interviewer", async () => {
    const { service, tx, audit, access } = makeHarness();
    const result = await service.recordExitInterview(user, instance.id, input);

    expect(access.assertVisible).toHaveBeenCalledWith(tx, user, instance.employeeId);
    expect(tx.exitInterview.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { offboardingId: instance.id },
        create: expect.objectContaining({
          tenantId: user.tenantId,
          offboardingId: instance.id,
          conductedByUserId: user.userId,
          interviewDate: new Date("2026-12-20T00:00:00.000Z"),
          responses: input.responses,
          rehireEligible: true,
        }),
      }),
    );
    expect(audit.record).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        action: "offboarding.exit_interview_recorded",
        entityType: "ExitInterview",
        before: undefined,
        after: {
          interviewDate: "2026-12-20",
          rehireEligible: true,
          hasFeedback: true,
          responseKeys: ["reasonForLeaving", "whatWentWell"],
        },
      }),
    );
    expect(result.exitInterview).toMatchObject({
      conductedByUserId: user.userId,
      rehireEligible: true,
      conductedBy: { id: user.userId, firstName: "Hana" },
    });
    expect(result.tasks).toHaveLength(1);
  });

  it("updates an existing interview and audits before/after summaries", async () => {
    const existing = {
      id: "88888888-8888-4888-8888-888888888888",
      interviewDate: new Date("2026-12-15T00:00:00.000Z"),
      responses: { reasonForLeaving: "Old reason" },
      overallFeedback: null,
      rehireEligible: false,
    };
    const { service, audit } = makeHarness({ existing });
    await service.recordExitInterview(user, instance.id, input);

    expect(audit.record).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        action: "offboarding.exit_interview_updated",
        before: {
          interviewDate: "2026-12-15",
          rehireEligible: false,
          hasFeedback: false,
          responseKeys: ["reasonForLeaving"],
        },
        after: expect.objectContaining({ interviewDate: "2026-12-20", rehireEligible: true }),
      }),
    );
  });

  it("rejects a cancelled offboarding instance", async () => {
    const { service } = makeHarness({ instance: { ...instance, status: "CANCELLED" } });
    await expectHttpError(service.recordExitInterview(user, instance.id, input), 409, "OFFBOARDING_CANCELLED");
  });

  it("rejects a missing or cross-tenant instance", async () => {
    const { service } = makeHarness({ instance: null });
    await expectHttpError(service.recordExitInterview(user, instance.id, input), 404, "OFFBOARDING_NOT_FOUND");
  });

  it("completes clearance when the final task is completed", async () => {
    const taskId = "99999999-9999-4999-8999-999999999999";
    const completedAt = new Date("2026-12-22T00:00:00.000Z");
    const tx = {
      offboardingInstance: {
        findUnique: jest.fn().mockResolvedValue(instance),
        update: jest.fn().mockResolvedValue({ ...instance, status: "COMPLETED", completedAt }),
      },
      offboardingTask: {
        findUnique: jest.fn().mockResolvedValue({ id: taskId, tenantId: user.tenantId, offboardingId: instance.id, status: "IN_PROGRESS", completedAt: null }),
        update: jest.fn().mockResolvedValue({ id: taskId, status: "COMPLETED", completedAt }),
        findMany: jest.fn().mockResolvedValue([{ status: "COMPLETED" }, { status: "COMPLETED" }]),
      },
    };
    const tenantPrisma = { run: jest.fn((_tenantId: string, callback: (client: typeof tx) => unknown) => callback(tx)) };
    const audit = { record: jest.fn().mockResolvedValue(undefined) };
    const outbox = { emit: jest.fn().mockResolvedValue(undefined) };
    const service = new OffboardingService(
      tenantPrisma as never,
      audit as never,
      { assertVisible: jest.fn() } as never,
      outbox as never,
      { createAdjustmentInTransaction: jest.fn(), deleteAdjustmentInTransaction: jest.fn() } as never,
    );

    const result = await service.updateTask(user, instance.id, taskId, { status: "COMPLETED" });

    expect(result.instance).toMatchObject({ id: instance.id, status: "COMPLETED", completedTasks: 2, totalTasks: 2, progressPercent: 100 });
    expect(tx.offboardingInstance.update).toHaveBeenCalledWith({
      where: { id: instance.id },
      data: { status: "COMPLETED", completedAt: expect.any(Date) },
    });
    expect(audit.record).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ action: "offboarding.completed", entityType: "OffboardingInstance", entityId: instance.id }),
    );
    expect(outbox.emit).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ eventType: "offboarding.completed", aggregateId: instance.id }),
    );
  });
});

describe("OffboardingService final settlement", () => {
  const openPeriod = {
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    tenantId: user.tenantId,
    year: 2026,
    month: 12,
    startDate: new Date("2026-12-01T00:00:00.000Z"),
    endDate: new Date("2026-12-31T00:00:00.000Z"),
    payDate: new Date("2026-12-31T00:00:00.000Z"),
    status: "OPEN",
  };
  const closedPeriod = {
    ...openPeriod,
    id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    month: 11,
    startDate: new Date("2026-11-01T00:00:00.000Z"),
    endDate: new Date("2026-11-30T00:00:00.000Z"),
    payDate: new Date("2026-11-30T00:00:00.000Z"),
    status: "CLOSED",
  };
  const draftRun = {
    id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    tenantId: user.tenantId,
    periodId: openPeriod.id,
    name: "December 2026",
    status: "DRAFT",
    createdAt: new Date("2026-12-01T00:00:00.000Z"),
  };
  const closedPeriodRun = {
    ...draftRun,
    id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
    periodId: closedPeriod.id,
    name: "November 2026",
  };
  const lockedRun = {
    ...draftRun,
    id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
    name: "October 2026",
    status: "FINALIZED",
  };
  const settlementEmployee = {
    ...employee,
    tenantId: user.tenantId,
    deletedAt: null,
  };
  const assignment = {
    id: "ffffffff-ffff-4fff-8fff-ffffffffffff",
    tenantId: user.tenantId,
    employeeId: instance.employeeId,
    status: "ACTIVE",
    baseSalary: "6000.00",
    effectiveFrom: new Date("2024-01-01T00:00:00.000Z"),
    effectiveTo: null,
  };
  const component = {
    id: "12121212-1212-4121-8121-121212121212",
    name: "Final Pay",
    code: "FINAL",
    type: "EARNING",
  };
  const editableAdjustment = {
    id: "13131313-1313-4131-8131-131313131313",
    tenantId: user.tenantId,
    payrollRunId: draftRun.id,
    employeeId: instance.employeeId,
    componentId: component.id,
    offboardingId: instance.id,
    description: "Final leave payout",
    amount: "150.50",
    kind: "ADDITION",
    reason: "Unused annual leave",
    createdByUserId: user.userId,
    createdAt: new Date("2026-12-10T00:00:00.000Z"),
  };
  const lockedAdjustment = {
    ...editableAdjustment,
    id: "14141414-1414-4141-8141-141414141414",
    payrollRunId: lockedRun.id,
    componentId: null,
    description: "Final bonus",
    amount: "200.00",
  };
  const input = {
    payrollRunId: draftRun.id,
    componentId: component.id,
    description: "Final leave payout",
    amount: "150.50",
    kind: "ADDITION" as const,
    reason: "Unused annual leave",
  };

  function makeSettlementHarness(options: {
    instance?: typeof instance | null;
    run?: Record<string, unknown> | null;
    assignment?: typeof assignment | null;
    adjustment?: Record<string, unknown> | null;
  } = {}) {
    const instanceRow = options.instance === undefined ? instance : options.instance;
    const allPeriods = [openPeriod, closedPeriod];
    const editableRuns = [draftRun, closedPeriodRun];
    const allRuns = [draftRun, closedPeriodRun, lockedRun];
    const runLookup = (id: string) =>
      options.run === undefined ? allRuns.find((run) => run.id === id) ?? null : options.run;
    const tx = {
      offboardingInstance: { findUnique: jest.fn().mockResolvedValue(instanceRow) },
      employee: { findUnique: jest.fn().mockResolvedValue(settlementEmployee) },
      payrollAdjustment: {
        findMany: jest.fn().mockResolvedValue([editableAdjustment, lockedAdjustment]),
        findUnique: jest.fn().mockResolvedValue(options.adjustment === undefined ? editableAdjustment : options.adjustment),
      },
      payrollRun: {
        findMany: jest.fn((args: { where?: { status?: unknown } }) => Promise.resolve(args.where?.status ? editableRuns : allRuns)),
        findUnique: jest.fn((args: { where: { id: string } }) => Promise.resolve(runLookup(args.where.id))),
      },
      payrollPeriod: {
        findMany: jest.fn().mockResolvedValue(allPeriods),
        findUnique: jest.fn((args: { where: { id: string } }) => Promise.resolve(allPeriods.find((period) => period.id === args.where.id) ?? null)),
      },
      salaryComponent: { findMany: jest.fn().mockResolvedValue([component]) },
      leaveBalance: {
        findMany: jest.fn().mockResolvedValue([
          {
            leaveTypeId: "lt-annual",
            year: 2026,
            entitledDays: "12",
            accruedDays: "2",
            carryOverDays: "1",
            usedDays: "10",
            pendingDays: "0",
            adjustmentDays: "0",
          },
        ]),
      },
      leaveType: { findMany: jest.fn().mockResolvedValue([{ id: "lt-annual", code: "ANNUAL" }]) },
      employeeSalaryAssignment: {
        findMany: jest.fn().mockResolvedValue(options.assignment === undefined ? [assignment] : options.assignment ? [options.assignment] : []),
        findFirst: jest.fn().mockResolvedValue(options.assignment === undefined ? assignment : options.assignment),
      },
      tenantSettings: {
        findUnique: jest.fn().mockResolvedValue({ features: { payrollRules: { currency: "eur" } } }),
      },
    };
    const tenantPrisma = { run: jest.fn((_tenantId: string, callback: (client: typeof tx) => unknown) => callback(tx)) };
    const audit = { record: jest.fn().mockResolvedValue(undefined) };
    const access = { assertVisible: jest.fn().mockResolvedValue(undefined) };
    const outbox = { emit: jest.fn().mockResolvedValue(undefined) };
    const payroll = {
      createAdjustmentInTransaction: jest.fn().mockResolvedValue({ ...editableAdjustment, amount: "150.50" }),
      deleteAdjustmentInTransaction: jest.fn().mockResolvedValue({ deleted: true }),
    };
    const service = new OffboardingService(
      tenantPrisma as never,
      audit as never,
      access as never,
      outbox as never,
      payroll as never,
    );
    return { service, tx, tenantPrisma, audit, access, payroll };
  }

  it("returns linked adjustments and only eligible editable payroll runs", async () => {
    const { service, tx, access } = makeSettlementHarness();
    const result = await service.getFinalSettlement(user, instance.id);

    expect(access.assertVisible).toHaveBeenCalledWith(tx, user, instance.employeeId);
    expect(result).toMatchObject({
      offboardingId: instance.id,
      employeeId: instance.employeeId,
      currency: "EUR",
      finalSettlement: {
        currency: "EUR",
        baseSalary: "6000.00",
        completedMonths: 35,
        eligibleLeaveDays: "5.00",
        leaveEncashment: { enabled: true, amount: "1000.00" },
        gratuity: { enabled: true, eligible: true, amount: "17500.00" },
        total: "18500.00",
      },
    });
    expect(result.eligibleRuns).toHaveLength(1);
    expect(result.eligibleRuns[0]).toMatchObject({
      id: draftRun.id,
      name: draftRun.name,
      status: "DRAFT",
      period: { id: openPeriod.id, year: 2026, month: 12, status: "OPEN" },
    });
    expect(result.adjustments).toHaveLength(2);
    expect(result.adjustments[0]).toMatchObject({
      id: editableAdjustment.id,
      amount: "150.50",
      offboardingId: instance.id,
      editable: true,
      component: { id: component.id, name: component.name, code: component.code },
      run: { id: draftRun.id, name: draftRun.name, status: "DRAFT" },
    });
    expect(result.adjustments[1]).toMatchObject({
      id: lockedAdjustment.id,
      editable: false,
      component: null,
      run: { id: lockedRun.id, status: "FINALIZED" },
    });
  });

  it("creates a linked adjustment in the existing transaction and returns the settlement", async () => {
    const { service, tx, payroll, access } = makeSettlementHarness();
    const result = await service.createFinalSettlementAdjustment(user, instance.id, input);

    expect(access.assertVisible).toHaveBeenCalledWith(tx, user, instance.employeeId);
    expect(payroll.createAdjustmentInTransaction).toHaveBeenCalledWith(
      tx,
      user,
      draftRun.id,
      { ...input, employeeId: instance.employeeId },
      { offboardingId: instance.id },
    );
    expect(result).toMatchObject({ offboardingId: instance.id, employeeId: instance.employeeId });
    expect(result.adjustments).toHaveLength(2);
  });

  it("rejects settlement changes on cancelled, missing, locked, or ineligible records", async () => {
    const cancelled = makeSettlementHarness({ instance: { ...instance, status: "CANCELLED" } });
    await expectHttpError(cancelled.service.createFinalSettlementAdjustment(user, instance.id, input), 409, "OFFBOARDING_CANCELLED");
    expect(cancelled.payroll.createAdjustmentInTransaction).not.toHaveBeenCalled();

    const missing = makeSettlementHarness({ instance: null });
    await expectHttpError(missing.service.createFinalSettlementAdjustment(user, instance.id, input), 404, "OFFBOARDING_NOT_FOUND");

    const locked = makeSettlementHarness({ run: lockedRun });
    await expectHttpError(
      locked.service.createFinalSettlementAdjustment(user, instance.id, { ...input, payrollRunId: lockedRun.id }),
      409,
      "PAYROLL_RUN_LOCKED",
    );
    expect(locked.payroll.createAdjustmentInTransaction).not.toHaveBeenCalled();

    const closed = makeSettlementHarness({ run: closedPeriodRun });
    await expectHttpError(
      closed.service.createFinalSettlementAdjustment(user, instance.id, { ...input, payrollRunId: closedPeriodRun.id }),
      409,
      "PAYROLL_PERIOD_CLOSED",
    );

    const noAssignment = makeSettlementHarness({ assignment: null });
    await expectHttpError(
      noAssignment.service.createFinalSettlementAdjustment(user, instance.id, input),
      409,
      "EMPLOYEE_NOT_ELIGIBLE_FOR_PAYROLL_RUN",
    );
    expect(noAssignment.payroll.createAdjustmentInTransaction).not.toHaveBeenCalled();
  });

  it("deletes only adjustments linked to the offboarding instance", async () => {
    const { service, tx, payroll } = makeSettlementHarness();
    const result = await service.deleteFinalSettlementAdjustment(user, instance.id, editableAdjustment.id);

    expect(payroll.deleteAdjustmentInTransaction).toHaveBeenCalledWith(
      tx,
      user,
      draftRun.id,
      editableAdjustment.id,
      { offboardingId: instance.id },
    );
    expect(result.offboardingId).toBe(instance.id);
  });

  it("rejects deleting an adjustment from another source or a cancelled offboarding", async () => {
    const mismatch = makeSettlementHarness({
      adjustment: { ...editableAdjustment, offboardingId: "99999999-9999-4999-8999-999999999999" },
    });
    await expectHttpError(
      mismatch.service.deleteFinalSettlementAdjustment(user, instance.id, editableAdjustment.id),
      404,
      "PAYROLL_ADJUSTMENT_NOT_FOUND",
    );
    expect(mismatch.payroll.deleteAdjustmentInTransaction).not.toHaveBeenCalled();

    const cancelled = makeSettlementHarness({ instance: { ...instance, status: "CANCELLED" } });
    await expectHttpError(
      cancelled.service.deleteFinalSettlementAdjustment(user, instance.id, editableAdjustment.id),
      409,
      "OFFBOARDING_CANCELLED",
    );
  });
});
