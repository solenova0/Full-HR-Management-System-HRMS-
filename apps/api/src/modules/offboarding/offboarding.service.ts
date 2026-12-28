import { Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { AccessService } from "../../common/access.service";
import { AuditService } from "../../common/audit.service";
import type { AuthUser } from "../../common/decorators";
import type {
  CreateOffboardingDto,
  OffboardingTaskUpdateDto,
  RecordExitInterviewDto,
  TalentListQueryDto,
} from "../../common/dto";
import { badRequest, conflict, forbidden, notFound } from "../../common/errors";
import { OutboxService } from "../../common/outbox.service";
import { pageArgs, paginated } from "../../common/pagination";
import { TenantPrismaService } from "../../common/prisma/tenant-prisma.service";
import { parseDateOnly } from "../../common/utils";

const EMPLOYEE_SUMMARY_SELECT = {
  id: true,
  employeeNumber: true,
  firstName: true,
  lastName: true,
  email: true,
  status: true,
  departmentId: true,
  positionId: true,
  locationId: true,
  hireDate: true,
  terminationDate: true,
} as const;

const CONDUCTED_BY_SELECT = {
  id: true,
  firstName: true,
  lastName: true,
  email: true,
} as const;

function exitInterviewAuditSummary(interview: { interviewDate: Date; responses: unknown; overallFeedback: string | null; rehireEligible: boolean | null }) {
  const responseKeys =
    interview.responses && typeof interview.responses === "object" && !Array.isArray(interview.responses)
      ? Object.keys(interview.responses as Record<string, unknown>)
      : [];
  return {
    interviewDate: interview.interviewDate.toISOString().slice(0, 10),
    rehireEligible: interview.rehireEligible,
    hasFeedback: Boolean(interview.overallFeedback),
    responseKeys,
  };
}

@Injectable()
export class OffboardingService {
  constructor(
    private readonly tenantPrisma: TenantPrismaService,
    private readonly audit: AuditService,
    private readonly access: AccessService,
    private readonly outbox: OutboxService,
  ) {}

  private async resolveEmployeeFilter(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    query: TalentListQueryDto,
  ): Promise<string[] | null> {
    let visible = await this.access.visibleEmployeeIds(tx, user);
    if (query.employeeId) {
      visible = visible === null ? [query.employeeId] : visible.filter((id) => id === query.employeeId);
    }
    if (query.search) {
      const search = query.search;
      const matches = await tx.employee.findMany({
        where: {
          tenantId: user.tenantId,
          ...(visible !== null ? { id: { in: visible } } : {}),
          OR: [
            { firstName: { contains: search, mode: "insensitive" } },
            { lastName: { contains: search, mode: "insensitive" } },
            { employeeNumber: { contains: search, mode: "insensitive" } },
            { email: { contains: search, mode: "insensitive" } },
          ],
        },
        select: { id: true },
      });
      visible = matches.map((employee) => employee.id);
    }
    return visible;
  }

  private async enrichInstances(tx: Prisma.TransactionClient, tenantId: string, rows: Awaited<ReturnType<typeof tx.offboardingInstance.findMany>>) {
    const employeeIds = [...new Set(rows.map((row) => row.employeeId))];
    const instanceIds = rows.map((row) => row.id);
    const [employees, tasks, exitInterviews] = await Promise.all([
      employeeIds.length ? tx.employee.findMany({ where: { tenantId, id: { in: employeeIds } }, select: EMPLOYEE_SUMMARY_SELECT }) : [],
      instanceIds.length
        ? tx.offboardingTask.findMany({ where: { tenantId, offboardingId: { in: instanceIds } }, select: { offboardingId: true, status: true } })
        : [],
      instanceIds.length
        ? tx.exitInterview.findMany({
            where: { tenantId, offboardingId: { in: instanceIds } },
            select: { offboardingId: true, interviewDate: true, rehireEligible: true },
          })
        : [],
    ]);
    const employeeById = new Map(employees.map((item) => [item.id, item]));
    const interviewByOffboarding = new Map(exitInterviews.map((item) => [item.offboardingId, item]));
    return rows.map((row) => {
      const instanceTasks = tasks.filter((task) => task.offboardingId === row.id);
      const totalTasks = instanceTasks.length;
      const completedTasks = instanceTasks.filter((task) => task.status === "COMPLETED").length;
      return {
        ...row,
        employee: employeeById.get(row.employeeId) ?? null,
        exitInterview: interviewByOffboarding.get(row.id) ?? null,
        totalTasks,
        completedTasks,
        progressPercent: totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0,
      };
    });
  }

  private async instanceDetail(tx: Prisma.TransactionClient, tenantId: string, id: string) {
    const instance = await tx.offboardingInstance.findUnique({ where: { id } });
    if (!instance || instance.tenantId !== tenantId) throw notFound("OFFBOARDING_NOT_FOUND", "Offboarding instance not found");
    const [employee, tasks, exitInterview] = await Promise.all([
      tx.employee.findUnique({ where: { id: instance.employeeId }, select: EMPLOYEE_SUMMARY_SELECT }),
      tx.offboardingTask.findMany({
        where: { tenantId, offboardingId: id },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      }),
      tx.exitInterview.findUnique({ where: { offboardingId: id } }),
    ]);
    const conductedBy = exitInterview
      ? await tx.user.findUnique({ where: { id: exitInterview.conductedByUserId }, select: CONDUCTED_BY_SELECT })
      : null;
    const totalTasks = tasks.length;
    const completedTasks = tasks.filter((task) => task.status === "COMPLETED").length;
    return {
      ...instance,
      employee,
      tasks,
      exitInterview: exitInterview ? { ...exitInterview, conductedBy } : null,
      totalTasks,
      completedTasks,
      progressPercent: totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0,
    };
  }

  async listInstances(user: AuthUser, query: TalentListQueryDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const { skip, take, page, pageSize } = pageArgs(query);
      if (query.status && !["PENDING", "IN_PROGRESS", "COMPLETED", "CANCELLED"].includes(query.status)) {
        return paginated([], 0, page, pageSize);
      }
      const employeeFilter = await this.resolveEmployeeFilter(tx, user, query);
      const where: Prisma.OffboardingInstanceWhereInput = {
        tenantId: user.tenantId,
        ...(query.status ? { status: query.status as never } : {}),
        ...(employeeFilter !== null ? { employeeId: { in: employeeFilter } } : {}),
      };
      const [rows, total] = await Promise.all([
        tx.offboardingInstance.findMany({ where, orderBy: { createdAt: "desc" }, skip, take }),
        tx.offboardingInstance.count({ where }),
      ]);
      return paginated(await this.enrichInstances(tx, user.tenantId, rows), total, page, pageSize);
    });
  }

  async getInstance(user: AuthUser, id: string) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const instance = await tx.offboardingInstance.findUnique({ where: { id } });
      if (!instance || instance.tenantId !== user.tenantId) throw notFound("OFFBOARDING_NOT_FOUND", "Offboarding instance not found");
      await this.access.assertVisible(tx, user, instance.employeeId);
      return this.instanceDetail(tx, user.tenantId, id);
    });
  }

  async createInstance(user: AuthUser, input: CreateOffboardingDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const employee = await tx.employee.findUnique({ where: { id: input.employeeId } });
      if (!employee || employee.tenantId !== user.tenantId || employee.deletedAt) {
        throw badRequest("INVALID_EMPLOYEE", "Employee not found");
      }
      if (employee.status === "TERMINATED") throw conflict("EMPLOYEE_TERMINATED", "Employee is already terminated");
      const lastWorkingDate = parseDateOnly(input.lastWorkingDate);
      if (lastWorkingDate.getTime() < employee.hireDate.getTime()) {
        throw badRequest("INVALID_LAST_WORKING_DATE", "lastWorkingDate cannot be before the employee's hire date");
      }
      const active = await tx.offboardingInstance.findFirst({
        where: { tenantId: user.tenantId, employeeId: input.employeeId, status: { in: ["PENDING", "IN_PROGRESS"] as never[] } },
      });
      if (active) throw conflict("OFFBOARDING_EXISTS", "Employee already has an active offboarding instance");
      const instance = await tx.offboardingInstance.create({
        data: {
          tenantId: user.tenantId,
          employeeId: input.employeeId,
          lastWorkingDate,
          reason: input.reason,
          status: "PENDING",
        },
      });
      await tx.offboardingTask.createMany({
        data: input.tasks.map((task, index) => ({
          tenantId: user.tenantId,
          offboardingId: instance.id,
          title: task.title,
          category: task.category,
          assigneeRole: task.assigneeRole,
          status: "PENDING",
          sortOrder: index + 1,
        })),
      });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "offboarding.created",
        entityType: "OffboardingInstance",
        entityId: instance.id,
        after: {
          employeeId: instance.employeeId,
          lastWorkingDate: input.lastWorkingDate,
          reason: instance.reason,
          taskCount: input.tasks.length,
        },
      });
      await this.outbox.emit(tx, {
        tenantId: user.tenantId,
        aggregateType: "OffboardingInstance",
        aggregateId: instance.id,
        eventType: "offboarding.started",
        payload: {
          offboardingId: instance.id,
          employeeId: instance.employeeId,
          lastWorkingDate: input.lastWorkingDate,
          reason: input.reason,
          taskCount: input.tasks.length,
        },
      });
      return this.instanceDetail(tx, user.tenantId, instance.id);
    });
  }

  async updateTask(user: AuthUser, instanceId: string, taskId: string, input: OffboardingTaskUpdateDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const instance = await tx.offboardingInstance.findUnique({ where: { id: instanceId } });
      if (!instance || instance.tenantId !== user.tenantId) {
        throw notFound("OFFBOARDING_NOT_FOUND", "Offboarding instance not found");
      }
      const canManage = user.permissions.includes("onboarding:manage");
      if (!canManage && instance.employeeId !== user.employeeId) {
        throw forbidden("OFFBOARDING_FORBIDDEN", "You can only update tasks on your own offboarding record");
      }
      if (instance.status === "COMPLETED" || instance.status === "CANCELLED") {
        throw conflict("OFFBOARDING_CLOSED", "Completed or cancelled offboarding instances cannot be modified");
      }
      const task = await tx.offboardingTask.findUnique({ where: { id: taskId } });
      if (!task || task.tenantId !== user.tenantId || task.offboardingId !== instanceId) {
        throw notFound("OFFBOARDING_TASK_NOT_FOUND", "Offboarding task not found");
      }
      const updatedTask = await tx.offboardingTask.update({
        where: { id: taskId },
        data: {
          status: input.status,
          completedAt:
            input.status === "COMPLETED" ? (task.status === "COMPLETED" && task.completedAt ? task.completedAt : new Date()) : null,
        },
      });
      const tasks = await tx.offboardingTask.findMany({
        where: { tenantId: user.tenantId, offboardingId: instanceId },
        select: { status: true },
      });
      const totalTasks = tasks.length;
      const completedTasks = tasks.filter((item) => item.status === "COMPLETED").length;
      const allCompleted = totalTasks > 0 && completedTasks === totalTasks;
      const anyStarted = tasks.some((item) => item.status !== "PENDING");
      const nextStatus = allCompleted ? "COMPLETED" : anyStarted ? "IN_PROGRESS" : "PENDING";
      let updatedInstance = instance;
      if (nextStatus !== instance.status || (allCompleted && !instance.completedAt)) {
        updatedInstance = await tx.offboardingInstance.update({
          where: { id: instanceId },
          data: {
            status: nextStatus,
            completedAt: allCompleted ? new Date() : null,
          },
        });
        if (nextStatus === "COMPLETED") {
          await this.audit.record(tx, {
            tenantId: user.tenantId,
            action: "offboarding.completed",
            entityType: "OffboardingInstance",
            entityId: instanceId,
            before: { status: instance.status },
            after: { status: "COMPLETED", completedAt: updatedInstance.completedAt?.toISOString() ?? null },
          });
          await this.outbox.emit(tx, {
            tenantId: user.tenantId,
            aggregateType: "OffboardingInstance",
            aggregateId: instanceId,
            eventType: "offboarding.completed",
            payload: {
              offboardingId: instanceId,
              employeeId: instance.employeeId,
              lastWorkingDate: instance.lastWorkingDate.toISOString().slice(0, 10),
              completedTasks,
              totalTasks,
            },
          });
        }
      }
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "offboarding.task_updated",
        entityType: "OffboardingTask",
        entityId: taskId,
        before: { status: task.status },
        after: { status: updatedTask.status },
        metadata: { offboardingId: instanceId, instanceStatus: updatedInstance.status },
      });
      return {
        task: updatedTask,
        instance: {
          id: updatedInstance.id,
          status: updatedInstance.status,
          completedAt: updatedInstance.completedAt,
          totalTasks,
          completedTasks,
          progressPercent: totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0,
        },
      };
    });
  }

  async recordExitInterview(user: AuthUser, instanceId: string, input: RecordExitInterviewDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const instance = await tx.offboardingInstance.findUnique({ where: { id: instanceId } });
      if (!instance || instance.tenantId !== user.tenantId) {
        throw notFound("OFFBOARDING_NOT_FOUND", "Offboarding instance not found");
      }
      if (instance.status === "CANCELLED") {
        throw conflict("OFFBOARDING_CANCELLED", "Cancelled offboarding cannot receive an exit interview");
      }
      await this.access.assertVisible(tx, user, instance.employeeId);
      const existing = await tx.exitInterview.findUnique({ where: { offboardingId: instanceId } });
      const interviewDate = parseDateOnly(input.interviewDate);
      const responses = (input.responses ?? {}) as Prisma.InputJsonValue;
      const saved = await tx.exitInterview.upsert({
        where: { offboardingId: instanceId },
        create: {
          tenantId: user.tenantId,
          offboardingId: instanceId,
          conductedByUserId: user.userId,
          interviewDate,
          responses,
          overallFeedback: input.overallFeedback ?? null,
          rehireEligible: input.rehireEligible ?? null,
        },
        update: {
          conductedByUserId: user.userId,
          interviewDate,
          responses,
          overallFeedback: input.overallFeedback ?? null,
          rehireEligible: input.rehireEligible ?? null,
        },
      });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: existing ? "offboarding.exit_interview_updated" : "offboarding.exit_interview_recorded",
        entityType: "ExitInterview",
        entityId: saved.id,
        before: existing ? exitInterviewAuditSummary(existing) : undefined,
        after: exitInterviewAuditSummary(saved),
        metadata: { offboardingId: instanceId, employeeId: instance.employeeId },
      });
      return this.instanceDetail(tx, user.tenantId, instanceId);
    });
  }
}
