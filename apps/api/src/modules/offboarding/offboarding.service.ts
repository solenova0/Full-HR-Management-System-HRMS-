import { Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { AccessService } from "../../common/access.service";
import { AuditService } from "../../common/audit.service";
import type { AuthUser } from "../../common/decorators";
import type {
  CreateOffboardingDto,
  FinalSettlementAdjustmentDto,
  OffboardingTaskUpdateDto,
  RecordExitInterviewDto,
  TalentListQueryDto,
} from "../../common/dto";
import { badRequest, conflict, forbidden, notFound } from "../../common/errors";
import { OutboxService } from "../../common/outbox.service";
import { pageArgs, paginated } from "../../common/pagination";
import { TenantPrismaService } from "../../common/prisma/tenant-prisma.service";
import { parseDateOnly } from "../../common/utils";
import { defaultPayrollRules } from "../payroll/payroll.calculator";
import { EDITABLE_ADJUSTMENT_RUN_STATUSES, moneyString, PayrollService } from "../payroll/payroll.service";
import { calculateFinalSettlementEstimate, type FinalSettlementPolicy } from "./final-settlement.calculator";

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

type PeriodEligibility =
  | { eligible: true }
  | { eligible: false; code: string; message: string };

function evaluateEmployeePeriodEligibility(
  employee: { hireDate: Date; terminationDate: Date | null; deletedAt: Date | null } | null,
  period: { status: string; startDate: Date; endDate: Date } | null,
  hasActiveAssignment: boolean,
): PeriodEligibility {
  if (!period) return { eligible: false, code: "INVALID_PERIOD", message: "Payroll period not found" };
  if (period.status !== "OPEN") {
    return { eligible: false, code: "PAYROLL_PERIOD_CLOSED", message: "Payroll period is closed" };
  }
  if (!employee || employee.deletedAt) {
    return { eligible: false, code: "INVALID_EMPLOYEE", message: "Employee not found" };
  }
  if (employee.hireDate > period.endDate) {
    return {
      eligible: false,
      code: "EMPLOYEE_NOT_ELIGIBLE_FOR_PAYROLL_RUN",
      message: "Employee was not hired by the end of the payroll period",
    };
  }
  if (employee.terminationDate && employee.terminationDate < period.startDate) {
    return {
      eligible: false,
      code: "EMPLOYEE_NOT_ELIGIBLE_FOR_PAYROLL_RUN",
      message: "Employee was terminated before the start of the payroll period",
    };
  }
  if (!hasActiveAssignment) {
    return {
      eligible: false,
      code: "EMPLOYEE_NOT_ELIGIBLE_FOR_PAYROLL_RUN",
      message: "Employee has no active salary assignment covering the payroll period",
    };
  }
  return { eligible: true };
}

@Injectable()
export class OffboardingService {
  constructor(
    private readonly tenantPrisma: TenantPrismaService,
    private readonly audit: AuditService,
    private readonly access: AccessService,
    private readonly outbox: OutboxService,
    private readonly payroll: PayrollService,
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

  private async resolveFinalSettlementInstance(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    instanceId: string,
  ) {
    const instance = await tx.offboardingInstance.findUnique({ where: { id: instanceId } });
    if (!instance || instance.tenantId !== user.tenantId) {
      throw notFound("OFFBOARDING_NOT_FOUND", "Offboarding instance not found");
    }
    await this.access.assertVisible(tx, user, instance.employeeId);
    return instance;
  }

  private async finalSettlementPayload(
    tx: Prisma.TransactionClient,
    tenantId: string,
    instance: { id: string; employeeId: string; lastWorkingDate: Date },
  ) {
    const balanceYear = instance.lastWorkingDate.getUTCFullYear();
    const [employee, adjustments, editableRuns, settings, leaveBalances, activeSalary] = await Promise.all([
      tx.employee.findUnique({ where: { id: instance.employeeId } }),
      tx.payrollAdjustment.findMany({
        where: { tenantId, offboardingId: instance.id },
        orderBy: { createdAt: "asc" },
      }),
      tx.payrollRun.findMany({
        where: { tenantId, status: { in: [...EDITABLE_ADJUSTMENT_RUN_STATUSES] as never[] } },
        orderBy: { createdAt: "desc" },
        take: 50,
      }),
      tx.tenantSettings.findUnique({ where: { tenantId } }),
      tx.leaveBalance.findMany({
        where: { tenantId, employeeId: instance.employeeId, year: balanceYear },
        select: {
          leaveTypeId: true,
          year: true,
          entitledDays: true,
          accruedDays: true,
          carryOverDays: true,
          usedDays: true,
          pendingDays: true,
          adjustmentDays: true,
        },
      }),
      tx.employeeSalaryAssignment.findFirst({
        where: {
          tenantId,
          employeeId: instance.employeeId,
          status: "ACTIVE",
          effectiveFrom: { lte: instance.lastWorkingDate },
          OR: [{ effectiveTo: null }, { effectiveTo: { gte: instance.lastWorkingDate } }],
        },
        orderBy: [{ effectiveFrom: "desc" }],
      }),
    ]);
    const leaveTypeIds = [...new Set(leaveBalances.map((balance) => balance.leaveTypeId))];
    const leaveTypes = leaveTypeIds.length
      ? await tx.leaveType.findMany({
          where: { tenantId, id: { in: leaveTypeIds } },
          select: { id: true, code: true },
        })
      : [];
    const leaveTypeCodeById = new Map(leaveTypes.map((leaveType) => [leaveType.id, leaveType.code]));
    const runIds = [...new Set([...adjustments.map((item) => item.payrollRunId), ...editableRuns.map((item) => item.id)])];
    const runs = runIds.length ? await tx.payrollRun.findMany({ where: { tenantId, id: { in: runIds } } }) : [];
    const periodIds = [...new Set(runs.map((item) => item.periodId))];
    const periods = periodIds.length
      ? await tx.payrollPeriod.findMany({ where: { tenantId, id: { in: periodIds } } })
      : [];
    const componentIds = [
      ...new Set(adjustments.map((item) => item.componentId).filter((value): value is string => Boolean(value))),
    ];
    const components = componentIds.length
      ? await tx.salaryComponent.findMany({
          where: { tenantId, id: { in: componentIds } },
          select: { id: true, name: true, code: true, type: true },
        })
      : [];
    const periodById = new Map(periods.map((item) => [item.id, item]));
    const runById = new Map(runs.map((item) => [item.id, item]));
    const componentById = new Map(components.map((item) => [item.id, item]));
    const validPeriods = editableRuns
      .map((run) => periodById.get(run.periodId))
      .filter((period): period is NonNullable<typeof period> => Boolean(period));
    let assignments: Awaited<ReturnType<typeof tx.employeeSalaryAssignment.findMany>> = [];
    if (employee && !employee.deletedAt && validPeriods.length > 0) {
      const minStart = new Date(Math.min(...validPeriods.map((period) => period.startDate.getTime())));
      const maxEnd = new Date(Math.max(...validPeriods.map((period) => period.endDate.getTime())));
      assignments = await tx.employeeSalaryAssignment.findMany({
        where: {
          tenantId,
          employeeId: instance.employeeId,
          status: "ACTIVE",
          effectiveFrom: { lte: maxEnd },
          OR: [{ effectiveTo: null }, { effectiveTo: { gte: minStart } }],
        },
        orderBy: [{ effectiveFrom: "desc" }],
      });
    }
    const eligibleRuns = editableRuns
      .filter((run) => {
        const period = periodById.get(run.periodId) ?? null;
        const hasActiveAssignment =
          period !== null &&
          assignments.some(
            (assignment) =>
              assignment.effectiveFrom <= period.endDate && (!assignment.effectiveTo || assignment.effectiveTo >= period.startDate),
          );
        return evaluateEmployeePeriodEligibility(
          employee && employee.tenantId === tenantId ? employee : null,
          period && period.tenantId === tenantId ? period : null,
          hasActiveAssignment,
        ).eligible;
      })
      .map((run) => {
        const period = periodById.get(run.periodId) ?? null;
        return {
          id: run.id,
          name: run.name,
          status: run.status,
          period: period
            ? {
                id: period.id,
                year: period.year,
                month: period.month,
                startDate: period.startDate,
                endDate: period.endDate,
                payDate: period.payDate,
                status: period.status,
              }
            : null,
        };
      });
    const features = (settings?.features ?? {}) as Record<string, unknown>;
    const rawRules = features.payrollRules;
    const ruleRecord =
      rawRules && typeof rawRules === "object" && !Array.isArray(rawRules)
        ? (rawRules as Record<string, unknown>)
        : {};
    const rawCurrency = typeof ruleRecord.currency === "string" ? ruleRecord.currency : "USD";
    const defaultPolicy = defaultPayrollRules().finalSettlement;
    const rawPolicy =
      ruleRecord.finalSettlement && typeof ruleRecord.finalSettlement === "object" && !Array.isArray(ruleRecord.finalSettlement)
        ? (ruleRecord.finalSettlement as Record<string, unknown>)
        : {};
    const finalSettlementPolicy: FinalSettlementPolicy = {
      leaveEncashmentEnabled:
        typeof rawPolicy.leaveEncashmentEnabled === "boolean"
          ? rawPolicy.leaveEncashmentEnabled
          : defaultPolicy.leaveEncashmentEnabled,
      gratuityEnabled:
        typeof rawPolicy.gratuityEnabled === "boolean" ? rawPolicy.gratuityEnabled : defaultPolicy.gratuityEnabled,
      gratuityDaysPerYear:
        typeof rawPolicy.gratuityDaysPerYear === "string" || typeof rawPolicy.gratuityDaysPerYear === "number"
          ? String(rawPolicy.gratuityDaysPerYear)
          : defaultPolicy.gratuityDaysPerYear,
      gratuityEligibilityMonths:
        typeof rawPolicy.gratuityEligibilityMonths === "number"
          ? rawPolicy.gratuityEligibilityMonths
          : defaultPolicy.gratuityEligibilityMonths,
    };
    const unpaidLeaveTypeCodes = Array.isArray(ruleRecord.unpaidLeaveTypeCodes)
      ? ruleRecord.unpaidLeaveTypeCodes.filter((code): code is string => typeof code === "string")
      : defaultPayrollRules().unpaidLeaveTypeCodes;
    const finalSettlement =
      employee && employee.tenantId === tenantId
        ? calculateFinalSettlementEstimate({
            baseSalary: activeSalary?.baseSalary ?? null,
            hireDate: employee.hireDate,
            lastWorkingDate: instance.lastWorkingDate,
            policy: finalSettlementPolicy,
            leaveBalances: leaveBalances.map((balance) => ({
              leaveTypeCode: leaveTypeCodeById.get(balance.leaveTypeId) ?? "",
              year: balance.year,
              entitledDays: balance.entitledDays,
              accruedDays: balance.accruedDays,
              carryOverDays: balance.carryOverDays,
              usedDays: balance.usedDays,
              pendingDays: balance.pendingDays,
              adjustmentDays: balance.adjustmentDays,
            })),
            unpaidLeaveTypeCodes,
            currency: rawCurrency,
          })
        : null;
    return {
      offboardingId: instance.id,
      employeeId: instance.employeeId,
      currency: rawCurrency.toUpperCase(),
      finalSettlement,
      eligibleRuns,
      adjustments: adjustments.map((adjustment) => {
        const run = runById.get(adjustment.payrollRunId) ?? null;
        const period = run ? periodById.get(run.periodId) ?? null : null;
        return {
          ...adjustment,
          amount: moneyString(adjustment.amount),
          component: adjustment.componentId ? componentById.get(adjustment.componentId) ?? null : null,
          run: run
            ? {
                id: run.id,
                name: run.name,
                status: run.status,
                period: period
                  ? {
                      id: period.id,
                      year: period.year,
                      month: period.month,
                      startDate: period.startDate,
                      endDate: period.endDate,
                      payDate: period.payDate,
                      status: period.status,
                    }
                  : null,
              }
            : null,
          editable: Boolean(run && EDITABLE_ADJUSTMENT_RUN_STATUSES.includes(run.status)),
        };
      }),
    };
  }

  async getFinalSettlement(user: AuthUser, instanceId: string) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const instance = await this.resolveFinalSettlementInstance(tx, user, instanceId);
      return this.finalSettlementPayload(tx, user.tenantId, instance);
    });
  }

  async createFinalSettlementAdjustment(
    user: AuthUser,
    instanceId: string,
    input: FinalSettlementAdjustmentDto,
  ) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const instance = await this.resolveFinalSettlementInstance(tx, user, instanceId);
      if (instance.status === "CANCELLED") {
        throw conflict("OFFBOARDING_CANCELLED", "Cancelled offboarding cannot receive final settlement adjustments");
      }
      const run = await tx.payrollRun.findUnique({ where: { id: input.payrollRunId } });
      if (!run || run.tenantId !== user.tenantId) throw notFound("PAYROLL_RUN_NOT_FOUND", "Payroll run not found");
      if (!EDITABLE_ADJUSTMENT_RUN_STATUSES.includes(run.status)) {
        throw conflict("PAYROLL_RUN_LOCKED", "Adjustments can only be added before a payroll run is submitted for approval");
      }
      const period = await tx.payrollPeriod.findUnique({ where: { id: run.periodId } });
      const validPeriod = period && period.tenantId === user.tenantId ? period : null;
      const employee = await tx.employee.findUnique({ where: { id: instance.employeeId } });
      const validEmployee = employee && employee.tenantId === user.tenantId ? employee : null;
      const assignment =
        validPeriod && validEmployee
          ? await tx.employeeSalaryAssignment.findFirst({
              where: {
                tenantId: user.tenantId,
                employeeId: instance.employeeId,
                status: "ACTIVE",
                effectiveFrom: { lte: validPeriod.endDate },
                OR: [{ effectiveTo: null }, { effectiveTo: { gte: validPeriod.startDate } }],
              },
              orderBy: [{ effectiveFrom: "desc" }],
            })
          : null;
      const eligibility = evaluateEmployeePeriodEligibility(validEmployee, validPeriod, Boolean(assignment));
      if (!eligibility.eligible) {
        if (eligibility.code === "INVALID_PERIOD" || eligibility.code === "INVALID_EMPLOYEE") {
          throw badRequest(eligibility.code, eligibility.message);
        }
        throw conflict(eligibility.code, eligibility.message);
      }
      await this.payroll.createAdjustmentInTransaction(
        tx,
        user,
        run.id,
        { ...input, employeeId: instance.employeeId },
        { offboardingId: instance.id },
      );
      return this.finalSettlementPayload(tx, user.tenantId, instance);
    });
  }

  async deleteFinalSettlementAdjustment(user: AuthUser, instanceId: string, adjustmentId: string) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const instance = await this.resolveFinalSettlementInstance(tx, user, instanceId);
      if (instance.status === "CANCELLED") {
        throw conflict("OFFBOARDING_CANCELLED", "Cancelled offboarding cannot change final settlement adjustments");
      }
      const adjustment = await tx.payrollAdjustment.findUnique({ where: { id: adjustmentId } });
      if (!adjustment || adjustment.tenantId !== user.tenantId || adjustment.offboardingId !== instance.id) {
        throw notFound("PAYROLL_ADJUSTMENT_NOT_FOUND", "Payroll adjustment not found");
      }
      await this.payroll.deleteAdjustmentInTransaction(
        tx,
        user,
        adjustment.payrollRunId,
        adjustmentId,
        { offboardingId: instance.id },
      );
      return this.finalSettlementPayload(tx, user.tenantId, instance);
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
