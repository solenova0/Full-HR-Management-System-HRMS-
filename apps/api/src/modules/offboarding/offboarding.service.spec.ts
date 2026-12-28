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
  const service = new OffboardingService(
    tenantPrisma as never,
    audit as never,
    access as never,
    outbox as never,
  );
  return { service, tx, tenantPrisma, audit, access };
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
