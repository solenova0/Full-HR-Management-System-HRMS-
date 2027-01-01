import { Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { AccessService } from "../../common/access.service";
import { AuditService } from "../../common/audit.service";
import type { AuthUser } from "../../common/decorators";
import type {
  CreateOnboardingDto,
  OnboardingTaskUpdateDto,
  OnboardingTemplateDto,
  TalentListQueryDto,
  UpdateOnboardingTemplateDto,
} from "../../common/dto";
import { badRequest, conflict, forbidden, notFound } from "../../common/errors";
import { OutboxService } from "../../common/outbox.service";
import { pageArgs, paginated } from "../../common/pagination";
import { TenantPrismaService } from "../../common/prisma/tenant-prisma.service";
import { addDays, formatDateOnly, parseDateOnly } from "../../common/utils";

export interface AutoOnboardingSummary {
  id: string;
  employeeId: string;
  templateId: string;
  startDate: Date;
  status: string;
  taskCount: number;
}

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
} as const;

@Injectable()
export class OnboardingService {
  constructor(
    private readonly tenantPrisma: TenantPrismaService,
    private readonly audit: AuditService,
    private readonly access: AccessService,
    private readonly outbox: OutboxService,
  ) {}

  private async validateDepartment(tx: Prisma.TransactionClient, tenantId: string, departmentId: string | null | undefined) {
    if (!departmentId) return;
    const department = await tx.department.findUnique({ where: { id: departmentId } });
    if (!department || department.tenantId !== tenantId) throw badRequest("INVALID_DEPARTMENT", "Department not found");
  }

  private async templateDetail(tx: Prisma.TransactionClient, tenantId: string, id: string) {
    const template = await tx.onboardingTemplate.findUnique({ where: { id } });
    if (!template || template.tenantId !== tenantId) throw notFound("TEMPLATE_NOT_FOUND", "Onboarding template not found");
    const tasks = await tx.onboardingTemplateTask.findMany({
      where: { tenantId, templateId: id },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    });
    let department: { id: string; name: string } | null = null;
    if (template.departmentId) {
      const found = await tx.department.findUnique({ where: { id: template.departmentId }, select: { id: true, name: true } });
      department = found ? { id: found.id, name: found.name } : null;
    }
    return { ...template, department, tasks };
  }

  async listTemplates(user: AuthUser, query: TalentListQueryDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const where: Prisma.OnboardingTemplateWhereInput = {
        tenantId: user.tenantId,
        ...(query.status === "ACTIVE" ? { isActive: true } : query.status === "INACTIVE" ? { isActive: false } : {}),
        ...(query.search ? { name: { contains: query.search, mode: "insensitive" } } : {}),
      };
      const templates = await tx.onboardingTemplate.findMany({
        where,
        orderBy: [{ isActive: "desc" }, { name: "asc" }],
      });
      const templateIds = templates.map((template) => template.id);
      const departmentIds = [...new Set(templates.map((template) => template.departmentId).filter((value): value is string => Boolean(value)))];
      const [tasks, departments] = await Promise.all([
        templateIds.length
          ? tx.onboardingTemplateTask.findMany({
              where: { tenantId: user.tenantId, templateId: { in: templateIds } },
              orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
            })
          : [],
        departmentIds.length
          ? tx.department.findMany({ where: { tenantId: user.tenantId, id: { in: departmentIds } }, select: { id: true, name: true } })
          : [],
      ]);
      const departmentById = new Map(departments.map((item) => [item.id, item]));
      return {
        data: templates.map((template) => ({
          ...template,
          department: template.departmentId ? departmentById.get(template.departmentId) ?? null : null,
          tasks: tasks.filter((task) => task.templateId === template.id),
        })),
      };
    });
  }

  async getTemplate(user: AuthUser, id: string) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => this.templateDetail(tx, user.tenantId, id));
  }

  async createTemplate(user: AuthUser, input: OnboardingTemplateDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      await this.validateDepartment(tx, user.tenantId, input.departmentId);
      const template = await tx.onboardingTemplate.create({
        data: {
          tenantId: user.tenantId,
          name: input.name,
          departmentId: input.departmentId ?? null,
          isActive: true,
        },
      });
      await tx.onboardingTemplateTask.createMany({
        data: input.tasks.map((task, index) => ({
          tenantId: user.tenantId,
          templateId: template.id,
          title: task.title,
          description: task.description ?? null,
          category: task.category,
          dueOffsetDays: task.dueOffsetDays,
          assigneeRole: task.assigneeRole,
          sortOrder: index + 1,
        })),
      });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "onboarding_template.created",
        entityType: "OnboardingTemplate",
        entityId: template.id,
        after: { name: template.name, departmentId: template.departmentId, taskCount: input.tasks.length },
      });
      return this.templateDetail(tx, user.tenantId, template.id);
    });
  }

  async updateTemplate(user: AuthUser, id: string, input: UpdateOnboardingTemplateDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const existing = await tx.onboardingTemplate.findUnique({ where: { id } });
      if (!existing || existing.tenantId !== user.tenantId) {
        throw notFound("TEMPLATE_NOT_FOUND", "Onboarding template not found");
      }
      await this.validateDepartment(tx, user.tenantId, input.departmentId);
      const existingTaskCount = await tx.onboardingTemplateTask.count({ where: { tenantId: user.tenantId, templateId: id } });
      const updated = await tx.onboardingTemplate.update({
        where: { id },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.departmentId !== undefined ? { departmentId: input.departmentId } : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        },
      });
      if (input.tasks !== undefined) {
        await tx.onboardingTemplateTask.deleteMany({ where: { tenantId: user.tenantId, templateId: id } });
        await tx.onboardingTemplateTask.createMany({
          data: input.tasks.map((task, index) => ({
            tenantId: user.tenantId,
            templateId: id,
            title: task.title,
            description: task.description ?? null,
            category: task.category,
            dueOffsetDays: task.dueOffsetDays,
            assigneeRole: task.assigneeRole,
            sortOrder: index + 1,
          })),
        });
      }
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "onboarding_template.updated",
        entityType: "OnboardingTemplate",
        entityId: id,
        before: { name: existing.name, departmentId: existing.departmentId, isActive: existing.isActive, taskCount: existingTaskCount },
        after: {
          name: updated.name,
          departmentId: updated.departmentId,
          isActive: updated.isActive,
          taskCount: input.tasks !== undefined ? input.tasks.length : existingTaskCount,
        },
      });
      return this.templateDetail(tx, user.tenantId, id);
    });
  }

  async deleteTemplate(user: AuthUser, id: string) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const existing = await tx.onboardingTemplate.findUnique({ where: { id } });
      if (!existing || existing.tenantId !== user.tenantId) {
        throw notFound("TEMPLATE_NOT_FOUND", "Onboarding template not found");
      }
      const instances = await tx.onboardingInstance.count({ where: { tenantId: user.tenantId, templateId: id } });
      if (instances > 0) {
        throw conflict("TEMPLATE_IN_USE", "Onboarding template is referenced by existing instances; deactivate it instead");
      }
      await tx.onboardingTemplateTask.deleteMany({ where: { tenantId: user.tenantId, templateId: id } });
      await tx.onboardingTemplate.delete({ where: { id } });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "onboarding_template.deleted",
        entityType: "OnboardingTemplate",
        entityId: id,
        before: { name: existing.name, departmentId: existing.departmentId, isActive: existing.isActive },
      });
      return { deleted: true };
    });
  }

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

  private async enrichInstances(tx: Prisma.TransactionClient, tenantId: string, rows: Awaited<ReturnType<typeof tx.onboardingInstance.findMany>>) {
    const employeeIds = [...new Set(rows.map((row) => row.employeeId))];
    const templateIds = [...new Set(rows.map((row) => row.templateId).filter((value): value is string => Boolean(value)))];
    const instanceIds = rows.map((row) => row.id);
    const [employees, templates, tasks] = await Promise.all([
      employeeIds.length ? tx.employee.findMany({ where: { tenantId, id: { in: employeeIds } }, select: EMPLOYEE_SUMMARY_SELECT }) : [],
      templateIds.length
        ? tx.onboardingTemplate.findMany({ where: { tenantId, id: { in: templateIds } }, select: { id: true, name: true, departmentId: true, isActive: true } })
        : [],
      instanceIds.length
        ? tx.onboardingTask.findMany({ where: { tenantId, onboardingId: { in: instanceIds } }, select: { onboardingId: true, status: true } })
        : [],
    ]);
    const employeeById = new Map(employees.map((item) => [item.id, item]));
    const templateById = new Map(templates.map((item) => [item.id, item]));
    return rows.map((row) => {
      const instanceTasks = tasks.filter((task) => task.onboardingId === row.id);
      const totalTasks = instanceTasks.length;
      const completedTasks = instanceTasks.filter((task) => task.status === "COMPLETED").length;
      return {
        ...row,
        employee: employeeById.get(row.employeeId) ?? null,
        template: row.templateId ? templateById.get(row.templateId) ?? null : null,
        totalTasks,
        completedTasks,
        progressPercent: totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0,
      };
    });
  }

  private async instanceDetail(tx: Prisma.TransactionClient, tenantId: string, id: string) {
    const instance = await tx.onboardingInstance.findUnique({ where: { id } });
    if (!instance || instance.tenantId !== tenantId) throw notFound("ONBOARDING_NOT_FOUND", "Onboarding instance not found");
    const [employee, template, tasks] = await Promise.all([
      tx.employee.findUnique({ where: { id: instance.employeeId }, select: EMPLOYEE_SUMMARY_SELECT }),
      instance.templateId
        ? tx.onboardingTemplate.findUnique({
            where: { id: instance.templateId },
            select: { id: true, name: true, departmentId: true, isActive: true },
          })
        : null,
      tx.onboardingTask.findMany({
        where: { tenantId, onboardingId: id },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      }),
    ]);
    const totalTasks = tasks.length;
    const completedTasks = tasks.filter((task) => task.status === "COMPLETED").length;
    return {
      ...instance,
      employee,
      template,
      tasks,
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
      const where: Prisma.OnboardingInstanceWhereInput = {
        tenantId: user.tenantId,
        ...(query.status ? { status: query.status as never } : {}),
        ...(employeeFilter !== null ? { employeeId: { in: employeeFilter } } : {}),
      };
      const [rows, total] = await Promise.all([
        tx.onboardingInstance.findMany({ where, orderBy: { createdAt: "desc" }, skip, take }),
        tx.onboardingInstance.count({ where }),
      ]);
      return paginated(await this.enrichInstances(tx, user.tenantId, rows), total, page, pageSize);
    });
  }

  async getInstance(user: AuthUser, id: string) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const instance = await tx.onboardingInstance.findUnique({ where: { id } });
      if (!instance || instance.tenantId !== user.tenantId) throw notFound("ONBOARDING_NOT_FOUND", "Onboarding instance not found");
      await this.access.assertVisible(tx, user, instance.employeeId);
      return this.instanceDetail(tx, user.tenantId, id);
    });
  }

  async autoCreateInstance(
    tx: Prisma.TransactionClient,
    tenantId: string,
    employee: { id: string; departmentId: string | null; hireDate: Date },
    source: string,
  ): Promise<AutoOnboardingSummary | null> {
    const templates = await tx.onboardingTemplate.findMany({
      where: { tenantId, isActive: true },
      orderBy: { createdAt: "asc" },
    });
    const template =
      templates.find((item) => item.departmentId && item.departmentId === employee.departmentId) ??
      templates.find((item) => item.departmentId === null) ??
      templates[0] ??
      null;
    if (!template) return null;
    const active = await tx.onboardingInstance.findFirst({
      where: { tenantId, employeeId: employee.id, status: { in: ["PENDING", "IN_PROGRESS"] as never[] } },
    });
    if (active) return null;
    const templateTasks = await tx.onboardingTemplateTask.findMany({
      where: { tenantId, templateId: template.id },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    });
    const startDate = employee.hireDate;
    const instance = await tx.onboardingInstance.create({
      data: {
        tenantId,
        employeeId: employee.id,
        templateId: template.id,
        startDate,
        status: "PENDING",
      },
    });
    if (templateTasks.length > 0) {
      await tx.onboardingTask.createMany({
        data: templateTasks.map((task) => ({
          tenantId,
          onboardingId: instance.id,
          title: task.title,
          description: task.description,
          category: task.category,
          dueDate: addDays(startDate, task.dueOffsetDays),
          assigneeRole: task.assigneeRole,
          status: "PENDING",
          sortOrder: task.sortOrder,
        })),
      });
    }
    const startDateText = formatDateOnly(startDate);
    await this.audit.record(tx, {
      tenantId,
      action: "onboarding.created",
      entityType: "OnboardingInstance",
      entityId: instance.id,
      after: {
        employeeId: instance.employeeId,
        templateId: instance.templateId,
        startDate: startDateText,
        taskCount: templateTasks.length,
        source,
      },
    });
    await this.outbox.emit(tx, {
      tenantId,
      aggregateType: "OnboardingInstance",
      aggregateId: instance.id,
      eventType: "onboarding.started",
      payload: {
        onboardingId: instance.id,
        employeeId: instance.employeeId,
        templateId: template.id,
        startDate: startDateText,
        taskCount: templateTasks.length,
      },
    });
    return {
      id: instance.id,
      employeeId: instance.employeeId,
      templateId: template.id,
      startDate: instance.startDate,
      status: instance.status,
      taskCount: templateTasks.length,
    };
  }

  async createInstance(user: AuthUser, input: CreateOnboardingDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const [employee, template] = await Promise.all([
        tx.employee.findUnique({ where: { id: input.employeeId } }),
        tx.onboardingTemplate.findUnique({ where: { id: input.templateId } }),
      ]);
      if (!employee || employee.tenantId !== user.tenantId || employee.deletedAt) {
        throw badRequest("INVALID_EMPLOYEE", "Employee not found");
      }
      if (employee.status === "TERMINATED") throw conflict("EMPLOYEE_TERMINATED", "Terminated employees cannot be onboarded");
      if (!template || template.tenantId !== user.tenantId || !template.isActive) {
        throw badRequest("INVALID_TEMPLATE", "Onboarding template not found or inactive");
      }
      const active = await tx.onboardingInstance.findFirst({
        where: { tenantId: user.tenantId, employeeId: input.employeeId, status: { in: ["PENDING", "IN_PROGRESS"] as never[] } },
      });
      if (active) throw conflict("ONBOARDING_EXISTS", "Employee already has an active onboarding instance");
      const startDate = parseDateOnly(input.startDate);
      const templateTasks = await tx.onboardingTemplateTask.findMany({
        where: { tenantId: user.tenantId, templateId: input.templateId },
        orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
      });
      const instance = await tx.onboardingInstance.create({
        data: {
          tenantId: user.tenantId,
          employeeId: input.employeeId,
          templateId: input.templateId,
          startDate,
          status: "PENDING",
        },
      });
      if (templateTasks.length > 0) {
        await tx.onboardingTask.createMany({
          data: templateTasks.map((task) => ({
            tenantId: user.tenantId,
            onboardingId: instance.id,
            title: task.title,
            description: task.description,
            category: task.category,
            dueDate: addDays(startDate, task.dueOffsetDays),
            assigneeRole: task.assigneeRole,
            status: "PENDING",
            sortOrder: task.sortOrder,
          })),
        });
      }
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "onboarding.created",
        entityType: "OnboardingInstance",
        entityId: instance.id,
        after: {
          employeeId: instance.employeeId,
          templateId: instance.templateId,
          startDate: input.startDate,
          taskCount: templateTasks.length,
        },
      });
      await this.outbox.emit(tx, {
        tenantId: user.tenantId,
        aggregateType: "OnboardingInstance",
        aggregateId: instance.id,
        eventType: "onboarding.started",
        payload: {
          onboardingId: instance.id,
          employeeId: instance.employeeId,
          templateId: input.templateId,
          startDate: input.startDate,
          taskCount: templateTasks.length,
        },
      });
      return this.instanceDetail(tx, user.tenantId, instance.id);
    });
  }

  async updateTask(user: AuthUser, instanceId: string, taskId: string, input: OnboardingTaskUpdateDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const instance = await tx.onboardingInstance.findUnique({ where: { id: instanceId } });
      if (!instance || instance.tenantId !== user.tenantId) {
        throw notFound("ONBOARDING_NOT_FOUND", "Onboarding instance not found");
      }
      const canManage = user.permissions.includes("onboarding:manage");
      if (!canManage && instance.employeeId !== user.employeeId) {
        throw forbidden("ONBOARDING_FORBIDDEN", "You can only update tasks on your own onboarding record");
      }
      if (instance.status === "COMPLETED" || instance.status === "CANCELLED") {
        throw conflict("ONBOARDING_CLOSED", "Completed or cancelled onboarding instances cannot be modified");
      }
      const task = await tx.onboardingTask.findUnique({ where: { id: taskId } });
      if (!task || task.tenantId !== user.tenantId || task.onboardingId !== instanceId) {
        throw notFound("ONBOARDING_TASK_NOT_FOUND", "Onboarding task not found");
      }
      const updatedTask = await tx.onboardingTask.update({
        where: { id: taskId },
        data: {
          status: input.status,
          completedAt:
            input.status === "COMPLETED" ? (task.status === "COMPLETED" && task.completedAt ? task.completedAt : new Date()) : null,
        },
      });
      const tasks = await tx.onboardingTask.findMany({
        where: { tenantId: user.tenantId, onboardingId: instanceId },
        select: { status: true },
      });
      const totalTasks = tasks.length;
      const completedTasks = tasks.filter((item) => item.status === "COMPLETED").length;
      const allCompleted = totalTasks > 0 && completedTasks === totalTasks;
      const anyStarted = tasks.some((item) => item.status !== "PENDING");
      const nextStatus = allCompleted ? "COMPLETED" : anyStarted ? "IN_PROGRESS" : "PENDING";
      let updatedInstance = instance;
      if (nextStatus !== instance.status || (allCompleted && !instance.completedAt)) {
        updatedInstance = await tx.onboardingInstance.update({
          where: { id: instanceId },
          data: {
            status: nextStatus,
            completedAt: allCompleted ? new Date() : null,
          },
        });
        if (nextStatus === "COMPLETED") {
          await this.audit.record(tx, {
            tenantId: user.tenantId,
            action: "onboarding.completed",
            entityType: "OnboardingInstance",
            entityId: instanceId,
            before: { status: instance.status },
            after: { status: "COMPLETED", completedAt: updatedInstance.completedAt?.toISOString() ?? null },
          });
          await this.outbox.emit(tx, {
            tenantId: user.tenantId,
            aggregateType: "OnboardingInstance",
            aggregateId: instanceId,
            eventType: "onboarding.completed",
            payload: { onboardingId: instanceId, employeeId: instance.employeeId, completedTasks, totalTasks },
          });
        }
      }
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "onboarding.task_updated",
        entityType: "OnboardingTask",
        entityId: taskId,
        before: { status: task.status },
        after: { status: updatedTask.status },
        metadata: { onboardingId: instanceId, instanceStatus: updatedInstance.status },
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
}
