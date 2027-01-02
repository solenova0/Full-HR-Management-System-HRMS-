import { Prisma } from "@prisma/client";
import type { AuthUser } from "../../common/decorators";
import { PerformanceService } from "./performance.service";

const tenantId = "22222222-2222-4222-8222-222222222222";

const manager: AuthUser = {
  userId: "user-manager",
  tenantId,
  membershipId: "membership-manager",
  sessionId: "session-manager",
  email: "manager@example.com",
  firstName: "Morgan",
  lastName: "Lee",
  roles: [{ id: "role-1", slug: "hr-admin", name: "HR Admin", dataScope: "TENANT" }],
  permissions: ["performance:manage"],
  dataScope: "TENANT",
  employeeId: "emp-manager",
};

const employeeUser: AuthUser = {
  ...manager,
  userId: "user-1",
  membershipId: "membership-1",
  sessionId: "session-1",
  email: "alex@example.com",
  roles: [],
  permissions: ["performance:read"],
  dataScope: "SELF",
  employeeId: "emp-1",
};

const employeeSummary = {
  id: "emp-1",
  employeeNumber: "EMP-001",
  firstName: "Alex",
  lastName: "Kim",
  email: "alex@example.com",
  departmentId: "dept-1",
  positionId: "pos-1",
  status: "ACTIVE",
};

const reviewerSummary = { ...employeeSummary, id: "emp-2", employeeNumber: "EMP-002", email: "reviewer@example.com" };

const cycle = {
  id: "cycle-1",
  tenantId,
  name: "2027 Annual Review",
  startDate: new Date("2027-01-01T00:00:00.000Z"),
  endDate: new Date("2027-12-31T00:00:00.000Z"),
  status: "ACTIVE",
};

const goal = {
  id: "goal-1",
  tenantId,
  cycleId: cycle.id,
  employeeId: "emp-1",
  title: "Improve onboarding",
  description: null,
  target: "Reduce time to productivity",
  weight: new Prisma.Decimal("20.00"),
  progress: 0,
  dueDate: new Date("2027-06-30T00:00:00.000Z"),
  status: "ACTIVE",
  createdAt: new Date("2027-01-02T09:00:00.000Z"),
};

const review = {
  id: "review-1",
  tenantId,
  cycleId: cycle.id,
  employeeId: "emp-1",
  reviewerEmployeeId: "emp-2",
  type: "MANAGER",
  status: "DRAFT",
  overallRating: new Prisma.Decimal("4.50"),
  strengths: null,
  improvements: null,
  comments: null,
  submittedAt: null,
  finalizedAt: null,
  createdAt: new Date("2027-01-02T09:00:00.000Z"),
};

function makeHarness() {
  const tx = {
    performanceCycle: {
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue(null),
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    goal: {
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue(null),
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    performanceReview: {
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue(null),
      findFirst: jest.fn().mockResolvedValue(null),
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    employee: { findMany: jest.fn().mockResolvedValue([]), findUnique: jest.fn().mockResolvedValue(null) },
  };
  const tenantPrisma = { run: jest.fn((_tenantId: string, callback: (client: typeof tx) => unknown) => callback(tx)) };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const access = {
    visibleEmployeeIds: jest.fn().mockResolvedValue(null),
    assertVisible: jest.fn().mockResolvedValue(undefined),
  };
  const service = new PerformanceService(tenantPrisma as never, audit as never, access as never);
  return { service, tx, audit, access };
}

function enrichEmployees(tx: ReturnType<typeof makeHarness>["tx"]) {
  tx.employee.findMany.mockResolvedValue([employeeSummary, reviewerSummary]);
  tx.performanceCycle.findMany.mockResolvedValue([cycle]);
}

describe("PerformanceService", () => {
  it("lists cycles with goal and review counts and ignores invalid status filters", async () => {
    const { service, tx } = makeHarness();
    tx.performanceCycle.findMany.mockResolvedValue([cycle]);
    tx.performanceCycle.count.mockResolvedValue(1);
    tx.goal.findMany.mockResolvedValue([{ cycleId: cycle.id }, { cycleId: cycle.id }]);
    tx.performanceReview.findMany.mockResolvedValue([{ cycleId: cycle.id }]);

    const result = await service.listCycles(manager, { page: 1, pageSize: 10, status: "ACTIVE", search: "annual" } as never);
    expect(result.meta).toEqual({ page: 1, pageSize: 10, total: 1, totalPages: 1 });
    expect(result.data[0]).toEqual(expect.objectContaining({ id: cycle.id, goalCount: 2, reviewCount: 1 }));
    expect(tx.performanceCycle.findMany).toHaveBeenCalledWith({
      where: { tenantId, status: "ACTIVE", name: { contains: "annual", mode: "insensitive" } },
      orderBy: { startDate: "desc" },
      skip: 0,
      take: 10,
    });

    const invalid = await service.listCycles(manager, { status: "BOGUS" } as never);
    expect(invalid.data).toEqual([]);
  });

  it("validates cycle dates, audits mutations, and protects cycles in use", async () => {
    const { service, tx, audit } = makeHarness();
    await expect(
      service.createCycle(manager, { name: "Invalid", startDate: "2027-12-31", endDate: "2027-01-01", status: "DRAFT" } as never),
    ).rejects.toThrow("startDate cannot be after endDate");

    tx.performanceCycle.create.mockResolvedValue(cycle);
    const created = await service.createCycle(manager, {
      name: cycle.name,
      startDate: "2027-01-01",
      endDate: "2027-12-31",
      status: "ACTIVE",
    } as never);
    expect(created).toEqual({ ...cycle, goalCount: 0, reviewCount: 0 });
    expect(audit.record).toHaveBeenCalledWith(tx, expect.objectContaining({ action: "performance_cycle.created" }));

    tx.performanceCycle.findUnique.mockResolvedValueOnce(cycle).mockResolvedValueOnce({ ...cycle, name: "Updated" });
    tx.performanceCycle.update.mockResolvedValue({ ...cycle, name: "Updated" });
    tx.goal.findMany.mockResolvedValue([]);
    tx.performanceReview.findMany.mockResolvedValue([]);
    const updated = await service.updateCycle(manager, cycle.id, { name: "Updated" } as never);
    expect(updated).toEqual(expect.objectContaining({ name: "Updated", goalCount: 0, reviewCount: 0 }));
    expect(audit.record).toHaveBeenCalledWith(tx, expect.objectContaining({ action: "performance_cycle.updated" }));

    tx.performanceCycle.findUnique.mockResolvedValue(cycle);
    tx.goal.count.mockResolvedValue(1);
    tx.performanceReview.count.mockResolvedValue(0);
    await expect(service.deleteCycle(manager, cycle.id)).rejects.toThrow("Performance cycle has goals or reviews and cannot be deleted");
    tx.goal.count.mockResolvedValue(0);
    tx.performanceCycle.delete.mockResolvedValue(cycle);
    await expect(service.deleteCycle(manager, cycle.id)).resolves.toEqual({ deleted: true });
    expect(audit.record).toHaveBeenCalledWith(tx, expect.objectContaining({ action: "performance_cycle.deleted" }));
  });

  it("scopes goal listings for employees and managers with search filters", async () => {
    const { service, tx, access } = makeHarness();
    tx.goal.findMany.mockResolvedValue([goal]);
    tx.goal.count.mockResolvedValue(1);
    tx.employee.findMany.mockResolvedValue([employeeSummary, reviewerSummary]);

    const own = await service.listGoals(employeeUser, { status: "ACTIVE" } as never);
    expect(tx.goal.findMany).toHaveBeenCalledWith({
      where: { tenantId, status: "ACTIVE", employeeId: { in: ["emp-1"] } },
      orderBy: { createdAt: "desc" },
      skip: 0,
      take: 20,
    });
    expect(own.data[0].employee).toEqual(employeeSummary);
    expect(access.visibleEmployeeIds).not.toHaveBeenCalled();

    tx.goal.findMany.mockClear();
    tx.employee.findMany.mockClear();
    access.visibleEmployeeIds.mockResolvedValue(["emp-1", "emp-2"]);
    tx.employee.findMany.mockResolvedValueOnce([{ id: "emp-1" }]).mockResolvedValueOnce([employeeSummary]);
    await service.listGoals(manager, { search: "alex", employeeId: "emp-1", cycleId: cycle.id, status: "ACTIVE" } as never);
    expect(access.visibleEmployeeIds).toHaveBeenCalledWith(tx, manager);
    expect(tx.employee.findMany).toHaveBeenNthCalledWith(1, {
      where: {
        tenantId,
        id: { in: ["emp-1"] },
        OR: [
          { firstName: { contains: "alex", mode: "insensitive" } },
          { lastName: { contains: "alex", mode: "insensitive" } },
          { employeeNumber: { contains: "alex", mode: "insensitive" } },
          { email: { contains: "alex", mode: "insensitive" } },
        ],
      },
      select: { id: true },
    });
    expect(tx.goal.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          employeeId: { in: ["emp-1"] },
          cycleId: cycle.id,
          OR: [
            { title: { contains: "alex", mode: "insensitive" } },
            { target: { contains: "alex", mode: "insensitive" } },
          ],
        }),
      }),
    );

    const invalid = await service.listGoals(manager, { status: "UNKNOWN" } as never);
    expect(invalid.data).toEqual([]);
  });

  it("validates goal creation references and closed cycles", async () => {
    const { service, tx, audit } = makeHarness();
    tx.employee.findUnique.mockResolvedValue({ id: "emp-1", tenantId, deletedAt: null });
    tx.performanceCycle.findUnique.mockResolvedValue({ ...cycle, status: "CLOSED" });
    await expect(service.createGoal(manager, { employeeId: "emp-1", cycleId: cycle.id, title: "Goal", target: "Target", weight: 10 } as never)).rejects.toThrow(
      "Performance cycle is closed",
    );

    tx.performanceCycle.findUnique.mockResolvedValue(cycle);
    tx.goal.create.mockResolvedValue(goal);
    enrichEmployees(tx);
    const created = await service.createGoal(manager, {
      employeeId: "emp-1",
      cycleId: cycle.id,
      title: goal.title,
      description: null,
      target: goal.target,
      weight: 20,
      dueDate: "2027-06-30",
    } as never);
    expect(tx.goal.create).toHaveBeenCalledWith({
      data: {
        tenantId,
        cycleId: cycle.id,
        employeeId: "emp-1",
        title: goal.title,
        description: null,
        target: goal.target,
        weight: 20,
        dueDate: new Date("2027-06-30T00:00:00.000Z"),
        progress: 0,
        status: "DRAFT",
      },
    });
    expect(audit.record).toHaveBeenCalledWith(tx, expect.objectContaining({ action: "goal.created" }));
    expect(created.employee).toEqual(employeeSummary);
  });

  it("restricts employee goal updates and enforces goal visibility", async () => {
    const { service, tx } = makeHarness();
    tx.goal.findUnique.mockResolvedValue(goal);
    enrichEmployees(tx);

    await expect(service.updateGoal(employeeUser, goal.id, { title: "Changed" } as never)).rejects.toThrow(
      "Employees may only update goal progress or status",
    );

    const progressGoal = { ...goal, progress: 50, status: "COMPLETED" };
    tx.goal.update.mockResolvedValue(progressGoal);
    const updated = await service.updateGoal(employeeUser, goal.id, { progress: 50, status: "COMPLETED" } as never);
    expect(tx.goal.update).toHaveBeenCalledWith({
      where: { id: goal.id },
      data: { progress: 50, status: "COMPLETED" },
    });
    expect(updated).toEqual(expect.objectContaining({ progress: 50, status: "COMPLETED" }));

    tx.goal.findUnique.mockResolvedValue({ ...goal, employeeId: "emp-2" });
    await expect(service.getGoal(employeeUser, goal.id)).rejects.toThrow("You can only view your own goals");

    tx.goal.findUnique.mockResolvedValue(goal);
    await expect(service.getGoal(employeeUser, goal.id)).resolves.toEqual(expect.objectContaining({ id: goal.id, employee: employeeSummary }));
  });

  it("validates review participants and prevents duplicate reviews", async () => {
    const { service, tx, audit } = makeHarness();
    tx.performanceCycle.findUnique.mockResolvedValue(cycle);
    tx.employee.findUnique.mockResolvedValue({ id: "emp-1", tenantId, deletedAt: null });

    await expect(
      service.createReview(manager, { cycleId: cycle.id, employeeId: "emp-1", reviewerEmployeeId: "emp-2", type: "SELF" } as never),
    ).rejects.toThrow("Self reviews must be assigned to the employee themselves");
    await expect(
      service.createReview(manager, { cycleId: cycle.id, employeeId: "emp-1", reviewerEmployeeId: "emp-1", type: "MANAGER" } as never),
    ).rejects.toThrow("Reviewer must differ from the employee for non-self reviews");

    tx.performanceReview.findFirst.mockResolvedValue(review);
    await expect(
      service.createReview(manager, { cycleId: cycle.id, employeeId: "emp-1", reviewerEmployeeId: "emp-2", type: "MANAGER" } as never),
    ).rejects.toThrow("A matching review already exists for this cycle");

    tx.performanceReview.findFirst.mockResolvedValue(null);
    tx.performanceReview.create.mockResolvedValue(review);
    enrichEmployees(tx);
    const created = await service.createReview(manager, {
      cycleId: cycle.id,
      employeeId: "emp-1",
      reviewerEmployeeId: "emp-2",
      type: "MANAGER",
      dueDate: "2027-07-01",
    } as never);
    expect(tx.performanceReview.create).toHaveBeenCalledWith({
      data: {
        tenantId,
        cycleId: cycle.id,
        employeeId: "emp-1",
        reviewerEmployeeId: "emp-2",
        type: "MANAGER",
        status: "DRAFT",
        dueDate: new Date("2027-07-01T00:00:00.000Z"),
      },
    });
    expect(audit.record).toHaveBeenCalledWith(tx, expect.objectContaining({ action: "performance_review.created" }));
    expect(created).toEqual(expect.objectContaining({ id: review.id, overallRating: "4.50", reviewer: reviewerSummary }));
  });

  it("enforces review workflow transitions and finalization permissions", async () => {
    const { service, tx, audit } = makeHarness();
    tx.performanceReview.findUnique.mockResolvedValue({ ...review, status: "FINALIZED" });
    await expect(service.updateReview(manager, review.id, { status: "SUBMITTED" } as never)).rejects.toThrow(
      "Finalized reviews cannot be modified",
    );

    tx.performanceReview.findUnique.mockResolvedValue({ ...review, status: "SUBMITTED", submittedAt: new Date("2027-01-02T10:00:00Z") });
    await expect(service.updateReview(employeeUser, review.id, { status: "FINALIZED" } as never)).rejects.toThrow(
      "Only performance managers can finalize reviews",
    );
    await expect(service.updateReview(manager, review.id, { status: "DRAFT" } as never)).rejects.toThrow(
      "Submitted reviews cannot be reverted to draft",
    );

    const finalized = {
      ...review,
      status: "FINALIZED",
      submittedAt: new Date("2027-01-02T10:00:00Z"),
      finalizedAt: new Date("2027-01-02T11:00:00Z"),
      overallRating: new Prisma.Decimal("4.25"),
    };
    tx.performanceReview.update.mockResolvedValue(finalized);
    enrichEmployees(tx);
    const result = await service.updateReview(manager, review.id, { status: "FINALIZED", overallRating: 4.25, comments: "Strong year" } as never);
    expect(tx.performanceReview.update).toHaveBeenCalledWith({
      where: { id: review.id },
      data: {
        status: "FINALIZED",
        overallRating: 4.25,
        comments: "Strong year",
        submittedAt: finalized.submittedAt,
        finalizedAt: expect.any(Date),
      },
    });
    expect(audit.record).toHaveBeenCalledWith(tx, expect.objectContaining({ action: "performance_review.finalized" }));
    expect(result).toEqual(expect.objectContaining({ status: "FINALIZED", overallRating: "4.25" }));

    tx.performanceReview.findUnique.mockResolvedValue({ ...review, type: "SELF", status: "DRAFT" });
    tx.performanceReview.update.mockResolvedValue({ ...review, type: "SELF", status: "SUBMITTED", submittedAt: new Date("2027-01-02T12:00:00Z") });
    await service.updateReview({ ...employeeUser, employeeId: "emp-1" }, review.id, { status: "SUBMITTED", overallRating: 4 } as never);
    expect(audit.record).toHaveBeenCalledWith(tx, expect.objectContaining({ action: "performance_review.submitted" }));
  });

  it("scopes review listings, checks participation, and deletes only drafts", async () => {
    const { service, tx, access } = makeHarness();
    tx.performanceReview.findMany.mockResolvedValue([review]);
    tx.performanceReview.count.mockResolvedValue(1);
    enrichEmployees(tx);

    const own = await service.listReviews(employeeUser, { status: "DRAFT" } as never);
    expect(tx.performanceReview.findMany).toHaveBeenCalledWith({
      where: { tenantId, status: "DRAFT", OR: [{ employeeId: "emp-1" }, { reviewerEmployeeId: "emp-1" }] },
      orderBy: { createdAt: "desc" },
      skip: 0,
      take: 20,
    });
    expect(own.data[0].overallRating).toBe("4.50");

    access.visibleEmployeeIds.mockResolvedValue(["emp-1"]);
    await service.listReviews(manager, { cycleId: cycle.id, reviewerEmployeeId: "emp-2" } as never);
    expect(tx.performanceReview.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({ where: { tenantId, cycleId: cycle.id, reviewerEmployeeId: "emp-2", employeeId: { in: ["emp-1"] } } }),
    );

    tx.performanceReview.findUnique.mockResolvedValue({ ...review, employeeId: "emp-2", reviewerEmployeeId: "emp-3" });
    await expect(service.getReview(employeeUser, review.id)).rejects.toThrow("You can only view reviews you participate in");
    tx.performanceReview.findUnique.mockResolvedValue({ ...review, reviewerEmployeeId: "emp-1" });
    await expect(service.getReview(employeeUser, review.id)).resolves.toEqual(expect.objectContaining({ id: review.id }));

    tx.performanceReview.findUnique.mockResolvedValue({ ...review, status: "SUBMITTED" });
    await expect(service.deleteReview(manager, review.id)).rejects.toThrow("Only draft reviews can be deleted");
    tx.performanceReview.findUnique.mockResolvedValue(review);
    tx.performanceReview.delete.mockResolvedValue(review);
    await expect(service.deleteReview(manager, review.id)).resolves.toEqual({ deleted: true });
  });
});
