import { Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { AccessService } from "../../common/access.service";
import { AuditService } from "../../common/audit.service";
import type { AuthUser } from "../../common/decorators";
import type {
  CreateGoalDto,
  CreatePerformanceCycleDto,
  CreatePerformanceReviewDto,
  SubmitReviewDto,
  TalentListQueryDto,
  UpdateGoalDto,
  UpdatePerformanceCycleDto,
} from "../../common/dto";
import { badRequest, conflict, forbidden, notFound } from "../../common/errors";
import { pageArgs, paginated } from "../../common/pagination";
import { TenantPrismaService } from "../../common/prisma/tenant-prisma.service";
import { parseDateOnly } from "../../common/utils";

const EMPLOYEE_SUMMARY_SELECT = {
  id: true,
  employeeNumber: true,
  firstName: true,
  lastName: true,
  email: true,
  departmentId: true,
  positionId: true,
  status: true,
} as const;

const CYCLE_STATUSES = ["DRAFT", "ACTIVE", "CLOSED"];
const GOAL_STATUSES = ["DRAFT", "ACTIVE", "COMPLETED", "CANCELLED"];
const REVIEW_STATUSES = ["DRAFT", "SUBMITTED", "FINALIZED"];

function ratingString(value: Prisma.Decimal | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  return new Prisma.Decimal(value).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP).toFixed(2);
}

@Injectable()
export class PerformanceService {
  constructor(
    private readonly tenantPrisma: TenantPrismaService,
    private readonly audit: AuditService,
    private readonly access: AccessService,
  ) {}

  private hasManage(user: AuthUser): boolean {
    return user.permissions.includes("performance:manage");
  }

  private canReadAll(user: AuthUser): boolean {
    return user.permissions.includes("performance:read_all") || this.hasManage(user);
  }

  private async validateEmployee(tx: Prisma.TransactionClient, tenantId: string, employeeId: string, code: string) {
    const employee = await tx.employee.findUnique({ where: { id: employeeId } });
    if (!employee || employee.tenantId !== tenantId || employee.deletedAt) {
      throw badRequest(code, code === "INVALID_EMPLOYEE" ? "Employee not found" : "Reviewer employee not found");
    }
    return employee;
  }

  private async employeeIdsFromSearch(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    query: TalentListQueryDto,
    ids: string[] | null,
  ): Promise<string[] | null> {
    let current = ids;
    if (query.employeeId) {
      current = current === null ? [query.employeeId] : current.filter((id) => id === query.employeeId);
    }
    if (query.search) {
      const search = query.search;
      const matches = await tx.employee.findMany({
        where: {
          tenantId: user.tenantId,
          ...(current !== null ? { id: { in: current } } : {}),
          OR: [
            { firstName: { contains: search, mode: "insensitive" } },
            { lastName: { contains: search, mode: "insensitive" } },
            { employeeNumber: { contains: search, mode: "insensitive" } },
            { email: { contains: search, mode: "insensitive" } },
          ],
        },
        select: { id: true },
      });
      current = matches.map((item) => item.id);
    }
    return current;
  }

  private async scopedEmployeeIds(tx: Prisma.TransactionClient, user: AuthUser, query: TalentListQueryDto): Promise<string[] | null> {
    const canAll = this.canReadAll(user);
    let ids: string[] | null;
    if (canAll) {
      ids = await this.access.visibleEmployeeIds(tx, user);
    } else {
      ids = user.employeeId ? [user.employeeId] : [];
    }
    return this.employeeIdsFromSearch(tx, user, query, ids);
  }

  private async enrichCycles(tx: Prisma.TransactionClient, tenantId: string, rows: Awaited<ReturnType<typeof tx.performanceCycle.findMany>>) {
    const cycleIds = rows.map((row) => row.id);
    const [goals, reviews] = await Promise.all([
      cycleIds.length ? tx.goal.findMany({ where: { tenantId, cycleId: { in: cycleIds } }, select: { cycleId: true } }) : [],
      cycleIds.length ? tx.performanceReview.findMany({ where: { tenantId, cycleId: { in: cycleIds } }, select: { cycleId: true } }) : [],
    ]);
    return rows.map((row) => ({
      ...row,
      goalCount: goals.filter((goal) => goal.cycleId === row.id).length,
      reviewCount: reviews.filter((review) => review.cycleId === row.id).length,
    }));
  }

  async listCycles(user: AuthUser, query: TalentListQueryDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const { skip, take, page, pageSize } = pageArgs(query);
      if (query.status && !CYCLE_STATUSES.includes(query.status)) return paginated([], 0, page, pageSize);
      const where: Prisma.PerformanceCycleWhereInput = {
        tenantId: user.tenantId,
        ...(query.status ? { status: query.status as never } : {}),
        ...(query.search ? { name: { contains: query.search, mode: "insensitive" } } : {}),
      };
      const [rows, total] = await Promise.all([
        tx.performanceCycle.findMany({ where, orderBy: { startDate: "desc" }, skip, take }),
        tx.performanceCycle.count({ where }),
      ]);
      return paginated(await this.enrichCycles(tx, user.tenantId, rows), total, page, pageSize);
    });
  }

  async getCycle(user: AuthUser, id: string) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const cycle = await tx.performanceCycle.findUnique({ where: { id } });
      if (!cycle || cycle.tenantId !== user.tenantId) throw notFound("CYCLE_NOT_FOUND", "Performance cycle not found");
      const [enriched] = await this.enrichCycles(tx, user.tenantId, [cycle]);
      return enriched;
    });
  }

  async createCycle(user: AuthUser, input: CreatePerformanceCycleDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const startDate = parseDateOnly(input.startDate);
      const endDate = parseDateOnly(input.endDate);
      if (startDate.getTime() > endDate.getTime()) {
        throw badRequest("INVALID_CYCLE_DATES", "startDate cannot be after endDate");
      }
      const cycle = await tx.performanceCycle.create({
        data: { tenantId: user.tenantId, name: input.name, startDate, endDate, status: input.status },
      });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "performance_cycle.created",
        entityType: "PerformanceCycle",
        entityId: cycle.id,
        after: { name: cycle.name, startDate: input.startDate, endDate: input.endDate, status: cycle.status },
      });
      return { ...cycle, goalCount: 0, reviewCount: 0 };
    });
  }

  async updateCycle(user: AuthUser, id: string, input: UpdatePerformanceCycleDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const existing = await tx.performanceCycle.findUnique({ where: { id } });
      if (!existing || existing.tenantId !== user.tenantId) throw notFound("CYCLE_NOT_FOUND", "Performance cycle not found");
      const startDate = input.startDate ? parseDateOnly(input.startDate) : existing.startDate;
      const endDate = input.endDate ? parseDateOnly(input.endDate) : existing.endDate;
      if (startDate.getTime() > endDate.getTime()) {
        throw badRequest("INVALID_CYCLE_DATES", "startDate cannot be after endDate");
      }
      const updated = await tx.performanceCycle.update({
        where: { id },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.startDate !== undefined ? { startDate } : {}),
          ...(input.endDate !== undefined ? { endDate } : {}),
          ...(input.status !== undefined ? { status: input.status } : {}),
        },
      });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "performance_cycle.updated",
        entityType: "PerformanceCycle",
        entityId: id,
        before: { name: existing.name, startDate: existing.startDate, endDate: existing.endDate, status: existing.status },
        after: { name: updated.name, startDate: updated.startDate, endDate: updated.endDate, status: updated.status },
      });
      const [enriched] = await this.enrichCycles(tx, user.tenantId, [updated]);
      return enriched;
    });
  }

  async deleteCycle(user: AuthUser, id: string) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const existing = await tx.performanceCycle.findUnique({ where: { id } });
      if (!existing || existing.tenantId !== user.tenantId) throw notFound("CYCLE_NOT_FOUND", "Performance cycle not found");
      const [goalCount, reviewCount] = await Promise.all([
        tx.goal.count({ where: { tenantId: user.tenantId, cycleId: id } }),
        tx.performanceReview.count({ where: { tenantId: user.tenantId, cycleId: id } }),
      ]);
      if (goalCount > 0 || reviewCount > 0) {
        throw conflict("CYCLE_IN_USE", "Performance cycle has goals or reviews and cannot be deleted");
      }
      await tx.performanceCycle.delete({ where: { id } });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "performance_cycle.deleted",
        entityType: "PerformanceCycle",
        entityId: id,
        before: { name: existing.name, status: existing.status },
      });
      return { deleted: true };
    });
  }

  private async enrichGoals(tx: Prisma.TransactionClient, tenantId: string, rows: Awaited<ReturnType<typeof tx.goal.findMany>>) {
    const employeeIds = [...new Set(rows.map((row) => row.employeeId))];
    const cycleIds = [...new Set(rows.map((row) => row.cycleId).filter((value): value is string => Boolean(value)))];
    const [employees, cycles] = await Promise.all([
      employeeIds.length ? tx.employee.findMany({ where: { tenantId, id: { in: employeeIds } }, select: EMPLOYEE_SUMMARY_SELECT }) : [],
      cycleIds.length
        ? tx.performanceCycle.findMany({ where: { tenantId, id: { in: cycleIds } }, select: { id: true, name: true, status: true } })
        : [],
    ]);
    const employeeById = new Map(employees.map((item) => [item.id, item]));
    const cycleById = new Map(cycles.map((item) => [item.id, item]));
    return rows.map((row) => ({
      ...row,
      employee: employeeById.get(row.employeeId) ?? null,
      cycle: row.cycleId ? cycleById.get(row.cycleId) ?? null : null,
    }));
  }

  async listGoals(user: AuthUser, query: TalentListQueryDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const { skip, take, page, pageSize } = pageArgs(query);
      if (query.status && !GOAL_STATUSES.includes(query.status)) return paginated([], 0, page, pageSize);
      const employeeIds = await this.scopedEmployeeIds(tx, user, query);
      const where: Prisma.GoalWhereInput = {
        tenantId: user.tenantId,
        ...(query.status ? { status: query.status as never } : {}),
        ...(query.cycleId ? { cycleId: query.cycleId } : {}),
        ...(employeeIds !== null ? { employeeId: { in: employeeIds } } : {}),
        ...(query.search
          ? {
              OR: [
                { title: { contains: query.search, mode: "insensitive" } },
                { target: { contains: query.search, mode: "insensitive" } },
              ],
            }
          : {}),
      };
      const [rows, total] = await Promise.all([
        tx.goal.findMany({ where, orderBy: { createdAt: "desc" }, skip, take }),
        tx.goal.count({ where }),
      ]);
      return paginated(await this.enrichGoals(tx, user.tenantId, rows), total, page, pageSize);
    });
  }

  async getGoal(user: AuthUser, id: string) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const goal = await tx.goal.findUnique({ where: { id } });
      if (!goal || goal.tenantId !== user.tenantId) throw notFound("GOAL_NOT_FOUND", "Goal not found");
      if (this.canReadAll(user)) {
        await this.access.assertVisible(tx, user, goal.employeeId);
      } else if (goal.employeeId !== user.employeeId) {
        throw forbidden("GOAL_FORBIDDEN", "You can only view your own goals");
      }
      const [enriched] = await this.enrichGoals(tx, user.tenantId, [goal]);
      return enriched;
    });
  }

  async createGoal(user: AuthUser, input: CreateGoalDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      await this.validateEmployee(tx, user.tenantId, input.employeeId, "INVALID_EMPLOYEE");
      if (input.cycleId) {
        const cycle = await tx.performanceCycle.findUnique({ where: { id: input.cycleId } });
        if (!cycle || cycle.tenantId !== user.tenantId) throw badRequest("INVALID_CYCLE", "Performance cycle not found");
        if (cycle.status === "CLOSED") throw conflict("CYCLE_CLOSED", "Performance cycle is closed");
      }
      const goal = await tx.goal.create({
        data: {
          tenantId: user.tenantId,
          cycleId: input.cycleId ?? null,
          employeeId: input.employeeId,
          title: input.title,
          description: input.description ?? null,
          target: input.target,
          weight: input.weight,
          dueDate: input.dueDate ? parseDateOnly(input.dueDate) : null,
          progress: 0,
          status: "DRAFT",
        },
      });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "goal.created",
        entityType: "Goal",
        entityId: goal.id,
        after: { employeeId: goal.employeeId, cycleId: goal.cycleId, title: goal.title, target: goal.target, weight: goal.weight },
      });
      const [enriched] = await this.enrichGoals(tx, user.tenantId, [goal]);
      return enriched;
    });
  }

  async updateGoal(user: AuthUser, id: string, input: UpdateGoalDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const existing = await tx.goal.findUnique({ where: { id } });
      if (!existing || existing.tenantId !== user.tenantId) throw notFound("GOAL_NOT_FOUND", "Goal not found");
      const canManage = this.hasManage(user);
      if (!canManage) {
        if (existing.employeeId !== user.employeeId) {
          throw forbidden("GOAL_FORBIDDEN", "You can only update your own goals");
        }
        const restrictedKeys = ["employeeId", "cycleId", "title", "description", "target", "weight", "dueDate"] as const;
        if (restrictedKeys.some((key) => input[key] !== undefined)) {
          throw forbidden("GOAL_FIELDS_FORBIDDEN", "Employees may only update goal progress or status");
        }
      }
      if (canManage) {
        if (input.employeeId !== undefined) await this.validateEmployee(tx, user.tenantId, input.employeeId, "INVALID_EMPLOYEE");
        if (input.cycleId) {
          const cycle = await tx.performanceCycle.findUnique({ where: { id: input.cycleId } });
          if (!cycle || cycle.tenantId !== user.tenantId) throw badRequest("INVALID_CYCLE", "Performance cycle not found");
          if (cycle.status === "CLOSED") throw conflict("CYCLE_CLOSED", "Performance cycle is closed");
        }
      }
      const updated = await tx.goal.update({
        where: { id },
        data: {
          ...(canManage && input.employeeId !== undefined ? { employeeId: input.employeeId } : {}),
          ...(canManage && input.cycleId !== undefined ? { cycleId: input.cycleId } : {}),
          ...(canManage && input.title !== undefined ? { title: input.title } : {}),
          ...(canManage && input.description !== undefined ? { description: input.description } : {}),
          ...(canManage && input.target !== undefined ? { target: input.target } : {}),
          ...(canManage && input.weight !== undefined ? { weight: input.weight } : {}),
          ...(canManage && input.dueDate !== undefined ? { dueDate: input.dueDate ? parseDateOnly(input.dueDate) : null } : {}),
          ...(input.progress !== undefined ? { progress: input.progress } : {}),
          ...(input.status !== undefined ? { status: input.status } : {}),
        },
      });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "goal.updated",
        entityType: "Goal",
        entityId: id,
        before: { title: existing.title, target: existing.target, weight: existing.weight, progress: existing.progress, status: existing.status },
        after: { title: updated.title, target: updated.target, weight: updated.weight, progress: updated.progress, status: updated.status },
      });
      const [enriched] = await this.enrichGoals(tx, user.tenantId, [updated]);
      return enriched;
    });
  }

  async deleteGoal(user: AuthUser, id: string) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const existing = await tx.goal.findUnique({ where: { id } });
      if (!existing || existing.tenantId !== user.tenantId) throw notFound("GOAL_NOT_FOUND", "Goal not found");
      await tx.goal.delete({ where: { id } });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "goal.deleted",
        entityType: "Goal",
        entityId: id,
        before: { employeeId: existing.employeeId, title: existing.title, target: existing.target, progress: existing.progress },
      });
      return { deleted: true };
    });
  }

  private async enrichReviews(tx: Prisma.TransactionClient, tenantId: string, rows: Awaited<ReturnType<typeof tx.performanceReview.findMany>>) {
    const employeeIds = [
      ...new Set([...rows.map((row) => row.employeeId), ...rows.map((row) => row.reviewerEmployeeId)]),
    ];
    const cycleIds = [...new Set(rows.map((row) => row.cycleId))];
    const [employees, cycles] = await Promise.all([
      employeeIds.length ? tx.employee.findMany({ where: { tenantId, id: { in: employeeIds } }, select: EMPLOYEE_SUMMARY_SELECT }) : [],
      cycleIds.length
        ? tx.performanceCycle.findMany({ where: { tenantId, id: { in: cycleIds } }, select: { id: true, name: true, status: true } })
        : [],
    ]);
    const employeeById = new Map(employees.map((item) => [item.id, item]));
    const cycleById = new Map(cycles.map((item) => [item.id, item]));
    return rows.map((row) => ({
      ...row,
      overallRating: ratingString(row.overallRating),
      employee: employeeById.get(row.employeeId) ?? null,
      reviewer: employeeById.get(row.reviewerEmployeeId) ?? null,
      cycle: cycleById.get(row.cycleId) ?? null,
    }));
  }

  async listReviews(user: AuthUser, query: TalentListQueryDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const { skip, take, page, pageSize } = pageArgs(query);
      if (query.status && !REVIEW_STATUSES.includes(query.status)) return paginated([], 0, page, pageSize);
      const canAll = this.canReadAll(user);
      const where: Prisma.PerformanceReviewWhereInput = {
        tenantId: user.tenantId,
        ...(query.status ? { status: query.status as never } : {}),
        ...(query.cycleId ? { cycleId: query.cycleId } : {}),
        ...(query.reviewerEmployeeId ? { reviewerEmployeeId: query.reviewerEmployeeId } : {}),
      };
      if (canAll) {
        const employeeIds = await this.employeeIdsFromSearch(
          tx,
          user,
          query,
          await this.access.visibleEmployeeIds(tx, user),
        );
        if (employeeIds !== null) where.employeeId = { in: employeeIds };
      } else {
        if (!user.employeeId) return paginated([], 0, page, pageSize);
        where.OR = [{ employeeId: user.employeeId }, { reviewerEmployeeId: user.employeeId }];
        if (query.employeeId) where.employeeId = query.employeeId;
      }
      const [rows, total] = await Promise.all([
        tx.performanceReview.findMany({ where, orderBy: { createdAt: "desc" }, skip, take }),
        tx.performanceReview.count({ where }),
      ]);
      return paginated(await this.enrichReviews(tx, user.tenantId, rows), total, page, pageSize);
    });
  }

  async getReview(user: AuthUser, id: string) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const review = await tx.performanceReview.findUnique({ where: { id } });
      if (!review || review.tenantId !== user.tenantId) throw notFound("REVIEW_NOT_FOUND", "Performance review not found");
      if (this.canReadAll(user)) {
        await this.access.assertVisible(tx, user, review.employeeId);
      } else if (review.employeeId !== user.employeeId && review.reviewerEmployeeId !== user.employeeId) {
        throw forbidden("REVIEW_FORBIDDEN", "You can only view reviews you participate in");
      }
      const [enriched] = await this.enrichReviews(tx, user.tenantId, [review]);
      return enriched;
    });
  }

  async createReview(user: AuthUser, input: CreatePerformanceReviewDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const cycle = await tx.performanceCycle.findUnique({ where: { id: input.cycleId } });
      if (!cycle || cycle.tenantId !== user.tenantId) throw badRequest("INVALID_CYCLE", "Performance cycle not found");
      if (cycle.status === "CLOSED") throw conflict("CYCLE_CLOSED", "Performance cycle is closed");
      await this.validateEmployee(tx, user.tenantId, input.employeeId, "INVALID_EMPLOYEE");
      await this.validateEmployee(tx, user.tenantId, input.reviewerEmployeeId, "INVALID_REVIEWER");
      if (input.type === "SELF" && input.employeeId !== input.reviewerEmployeeId) {
        throw badRequest("INVALID_REVIEWER", "Self reviews must be assigned to the employee themselves");
      }
      if (input.type !== "SELF" && input.employeeId === input.reviewerEmployeeId) {
        throw badRequest("INVALID_REVIEWER", "Reviewer must differ from the employee for non-self reviews");
      }
      const duplicate = await tx.performanceReview.findFirst({
        where: {
          tenantId: user.tenantId,
          cycleId: input.cycleId,
          employeeId: input.employeeId,
          reviewerEmployeeId: input.reviewerEmployeeId,
          type: input.type,
        },
      });
      if (duplicate) throw conflict("REVIEW_EXISTS", "A matching review already exists for this cycle");
      const review = await tx.performanceReview.create({
        data: {
          tenantId: user.tenantId,
          cycleId: input.cycleId,
          employeeId: input.employeeId,
          reviewerEmployeeId: input.reviewerEmployeeId,
          type: input.type,
          status: "DRAFT",
          dueDate: input.dueDate ? parseDateOnly(input.dueDate) : null,
        },
      });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "performance_review.created",
        entityType: "PerformanceReview",
        entityId: review.id,
        after: {
          cycleId: review.cycleId,
          employeeId: review.employeeId,
          reviewerEmployeeId: review.reviewerEmployeeId,
          type: review.type,
          status: review.status,
        },
      });
      const [enriched] = await this.enrichReviews(tx, user.tenantId, [review]);
      return enriched;
    });
  }

  async updateReview(user: AuthUser, id: string, input: SubmitReviewDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const existing = await tx.performanceReview.findUnique({ where: { id } });
      if (!existing || existing.tenantId !== user.tenantId) throw notFound("REVIEW_NOT_FOUND", "Performance review not found");
      if (existing.status === "FINALIZED") throw conflict("REVIEW_FINALIZED", "Finalized reviews cannot be modified");
      const canManage = this.hasManage(user);
      if (input.status === "FINALIZED" && !canManage) {
        throw forbidden("REVIEW_FINALIZE_FORBIDDEN", "Only performance managers can finalize reviews");
      }
      if (!canManage) {
        const isReviewer = existing.reviewerEmployeeId === user.employeeId;
        const isSelfEmployee = existing.type === "SELF" && existing.employeeId === user.employeeId;
        if (!isReviewer && !isSelfEmployee) {
          throw forbidden("REVIEW_FORBIDDEN", "You are not allowed to submit this review");
        }
      }
      if (input.status === "DRAFT" && existing.status !== "DRAFT") {
        throw conflict("INVALID_REVIEW_TRANSITION", "Submitted reviews cannot be reverted to draft");
      }
      if (input.status === "FINALIZED" && existing.status !== "SUBMITTED") {
        throw conflict("INVALID_REVIEW_TRANSITION", "Only submitted reviews can be finalized");
      }
      const now = new Date();
      const submittedAt =
        input.status === "SUBMITTED" ? (existing.submittedAt ?? now) : existing.submittedAt;
      const finalizedAt = input.status === "FINALIZED" ? now : existing.finalizedAt;
      const updated = await tx.performanceReview.update({
        where: { id },
        data: {
          status: input.status,
          overallRating: input.overallRating,
          ...(input.strengths !== undefined ? { strengths: input.strengths } : {}),
          ...(input.improvements !== undefined ? { improvements: input.improvements } : {}),
          ...(input.comments !== undefined ? { comments: input.comments } : {}),
          submittedAt: input.status === "DRAFT" ? null : submittedAt,
          finalizedAt,
        },
      });
      const action =
        input.status === "SUBMITTED"
          ? "performance_review.submitted"
          : input.status === "FINALIZED"
            ? "performance_review.finalized"
            : "performance_review.updated";
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action,
        entityType: "PerformanceReview",
        entityId: id,
        before: { status: existing.status, overallRating: existing.overallRating?.toString() ?? null },
        after: { status: updated.status, overallRating: updated.overallRating?.toString() ?? null },
      });
      const [enriched] = await this.enrichReviews(tx, user.tenantId, [updated]);
      return enriched;
    });
  }

  async deleteReview(user: AuthUser, id: string) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const existing = await tx.performanceReview.findUnique({ where: { id } });
      if (!existing || existing.tenantId !== user.tenantId) throw notFound("REVIEW_NOT_FOUND", "Performance review not found");
      if (existing.status !== "DRAFT") throw conflict("REVIEW_NOT_DRAFT", "Only draft reviews can be deleted");
      await tx.performanceReview.delete({ where: { id } });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "performance_review.deleted",
        entityType: "PerformanceReview",
        entityId: id,
        before: { employeeId: existing.employeeId, reviewerEmployeeId: existing.reviewerEmployeeId, cycleId: existing.cycleId, status: existing.status },
      });
      return { deleted: true };
    });
  }
}
