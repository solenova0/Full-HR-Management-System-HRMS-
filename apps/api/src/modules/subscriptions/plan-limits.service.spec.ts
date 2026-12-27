import { HttpException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { PlanLimitsService } from "./plan-limits.service";

function makeTx(options: {
  subscription: { id: string; planId: string; seats: number } | null;
  plan: { id: string; code: string; employeeLimit: number } | null;
  activeMemberships: number;
  activeEmployees: number;
}) {
  return {
    $queryRaw: jest.fn().mockResolvedValue([]),
    subscription: { findFirst: jest.fn().mockResolvedValue(options.subscription) },
    plan: { findUnique: jest.fn().mockResolvedValue(options.plan) },
    membership: { count: jest.fn().mockResolvedValue(options.activeMemberships) },
    employee: { count: jest.fn().mockResolvedValue(options.activeEmployees) },
  };
}

async function expectConflict(promise: Promise<void>, code: string): Promise<void> {
  try {
    await promise;
    throw new Error("Expected conflict error");
  } catch (error) {
    expect(error).toBeInstanceOf(HttpException);
    expect((error as HttpException).getStatus()).toBe(409);
    expect((error as HttpException).getResponse()).toMatchObject({ code });
  }
}

describe("PlanLimitsService", () => {
  const service = new PlanLimitsService();
  const subscription = { id: "sub-1", planId: "plan-1", seats: 2 };
  const plan = { id: "plan-1", code: "STARTER", employeeLimit: 3 };

  it("allows employee creation below the plan limit", async () => {
    const tx = makeTx({ subscription, plan, activeMemberships: 1, activeEmployees: 2 });
    await expect(service.assertCanAddEmployee(tx as unknown as Prisma.TransactionClient, "tenant-1")).resolves.toBeUndefined();
    expect(tx.$queryRaw).toHaveBeenCalled();
  });

  it("rejects employee creation at the plan limit", async () => {
    const tx = makeTx({ subscription, plan, activeMemberships: 1, activeEmployees: 3 });
    await expectConflict(service.assertCanAddEmployee(tx as unknown as Prisma.TransactionClient, "tenant-1"), "PLAN_EMPLOYEE_LIMIT_EXCEEDED");
  });

  it("rejects member creation at the seat limit", async () => {
    const tx = makeTx({ subscription, plan, activeMemberships: 2, activeEmployees: 1 });
    await expectConflict(service.assertCanAddMember(tx as unknown as Prisma.TransactionClient, "tenant-1"), "PLAN_SEAT_LIMIT_EXCEEDED");
  });

  it("does not enforce limits when no subscription exists", async () => {
    const tx = makeTx({ subscription: null, plan: null, activeMemberships: 100, activeEmployees: 100 });
    await expect(service.assertCanAddEmployee(tx as unknown as Prisma.TransactionClient, "tenant-1")).resolves.toBeUndefined();
    await expect(service.assertCanAddMember(tx as unknown as Prisma.TransactionClient, "tenant-1")).resolves.toBeUndefined();
  });
});
