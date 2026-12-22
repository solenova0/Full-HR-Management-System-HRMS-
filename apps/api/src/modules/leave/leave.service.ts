import { Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { AccessService } from "../../common/access.service";
import { AuditService } from "../../common/audit.service";
import type { AuthUser } from "../../common/decorators";
import type {
  CreateLeavePolicyDto,
  CreateLeaveRequestDto,
  CreateLeaveTypeDto,
  LeaveBalanceQueryDto,
  LeaveDecisionDto,
  LeaveListQueryDto,
  UpdateLeavePolicyDto,
  UpdateLeaveTypeDto,
} from "../../common/dto";
import { badRequest, conflict, forbidden, notFound } from "../../common/errors";
import { pageArgs, paginated } from "../../common/pagination";
import { TenantPrismaService } from "../../common/prisma/tenant-prisma.service";
import { addDays, eachDate, formatDateOnly, parseDateOnly, round2 } from "../../common/utils";

function num(value: Prisma.Decimal | number | string | null | undefined): number {
  if (value === null || value === undefined) return 0;
  return Number(value.toString());
}

function yearBounds(year: number): { start: Date; end: Date } {
  return { start: new Date(Date.UTC(year, 0, 1)), end: new Date(Date.UTC(year, 11, 31)) };
}

interface WorkingDay {
  date: Date;
  portion: "FULL" | "MORNING" | "AFTERNOON";
  days: number;
}

@Injectable()
export class LeaveService {
  constructor(
    private readonly tenantPrisma: TenantPrismaService,
    private readonly audit: AuditService,
    private readonly access: AccessService,
  ) {}

  private async scopeIds(tx: Prisma.TransactionClient, user: AuthUser): Promise<string[] | null> {
    if (user.permissions.includes("leave:read_all") || user.permissions.includes("leave:manage")) return null;
    if (user.permissions.includes("leave:read_team")) return this.access.visibleEmployeeIds(tx, user);
    if (user.permissions.includes("leave:read_self") || user.permissions.includes("leave:request")) {
      return user.employeeId ? [user.employeeId] : [];
    }
    return [];
  }

  private async findPolicy(
    tx: Prisma.TransactionClient,
    tenantId: string,
    employee: { locationId: string | null; employmentType: string },
    leaveTypeId: string,
    year: number,
  ) {
    const { start, end } = yearBounds(year);
    const policies = await tx.leavePolicy.findMany({
      where: {
        tenantId,
        leaveTypeId,
        effectiveFrom: { lte: end },
        OR: [{ effectiveTo: null }, { effectiveTo: { gte: start } }],
      },
      orderBy: { effectiveFrom: "desc" },
    });
    const matching = policies.filter((policy) => {
      if (policy.locationId && policy.locationId !== employee.locationId) return false;
      if (policy.employmentType && policy.employmentType !== employee.employmentType) return false;
      return true;
    });
    matching.sort((a, b) => {
      const score = (p: typeof a) => (p.locationId ? 2 : 0) + (p.employmentType ? 1 : 0);
      return score(b) - score(a);
    });
    return matching[0] ?? null;
  }

  private async ensureBalance(
    tx: Prisma.TransactionClient,
    tenantId: string,
    employee: { id: string; locationId: string | null; employmentType: string },
    leaveTypeId: string,
    year: number,
  ) {
    const existing = await tx.leaveBalance.findUnique({
      where: { tenantId_employeeId_leaveTypeId_year: { tenantId, employeeId: employee.id, leaveTypeId, year } },
    });
    if (existing) return existing;
    const policy = await this.findPolicy(tx, tenantId, employee, leaveTypeId, year);
    let entitled = 0;
    let accrued = 0;
    let carryOver = 0;
    if (policy) {
      const entitlement = num(policy.entitlementDays);
      if (policy.accrualMethod === "ANNUAL_GRANT") {
        if (policy.effectiveFrom <= yearBounds(year).end) entitled = entitlement;
      } else if (policy.accrualMethod === "MONTHLY_ACCRUAL") {
        const { start: yearStart, end: yearEnd } = yearBounds(year);
        const effectiveStart = policy.effectiveFrom.getTime() > yearStart.getTime() ? policy.effectiveFrom : yearStart;
        const now = new Date();
        const asOf =
          year < now.getUTCFullYear() ? yearEnd : year > now.getUTCFullYear() ? effectiveStart : now;
        if (asOf.getTime() >= effectiveStart.getTime()) {
          let months = (asOf.getUTCFullYear() - effectiveStart.getUTCFullYear()) * 12 + (asOf.getUTCMonth() - effectiveStart.getUTCMonth()) + 1;
          months = Math.max(0, Math.min(12, months));
          accrued = months * num(policy.accrualRateDays);
          if (entitlement > 0) accrued = Math.min(accrued, entitlement);
        }
      }
      const maxCarry = num(policy.maxCarryOverDays);
      if (maxCarry > 0) {
        const previous = await tx.leaveBalance.findUnique({
          where: { tenantId_employeeId_leaveTypeId_year: { tenantId, employeeId: employee.id, leaveTypeId, year: year - 1 } },
        });
        if (previous) {
          const remaining =
            num(previous.entitledDays) + num(previous.accruedDays) + num(previous.carryOverDays) + num(previous.adjustmentDays) -
            num(previous.usedDays) - num(previous.pendingDays);
          carryOver = Math.max(0, Math.min(remaining, maxCarry));
        }
      }
    }
    return tx.leaveBalance.create({
      data: {
        tenantId,
        employeeId: employee.id,
        leaveTypeId,
        year,
        entitledDays: round2(entitled).toFixed(2),
        accruedDays: round2(accrued).toFixed(2),
        carryOverDays: round2(carryOver).toFixed(2),
      },
    });
  }

  private available(balance: {
    entitledDays: Prisma.Decimal;
    accruedDays: Prisma.Decimal;
    carryOverDays: Prisma.Decimal;
    adjustmentDays: Prisma.Decimal;
    usedDays: Prisma.Decimal;
    pendingDays: Prisma.Decimal;
  }): number {
    return round2(
      num(balance.entitledDays) + num(balance.accruedDays) + num(balance.carryOverDays) + num(balance.adjustmentDays) -
        num(balance.usedDays) - num(balance.pendingDays),
    );
  }

  async listTypes(user: AuthUser) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const types = await tx.leaveType.findMany({ where: { tenantId: user.tenantId }, orderBy: { name: "asc" } });
      const policies = await tx.leavePolicy.findMany({
        where: { tenantId: user.tenantId },
        orderBy: { effectiveFrom: "desc" },
      });
      return types.map((type) => ({
        ...type,
        policies: policies.filter((policy) => policy.leaveTypeId === type.id),
      }));
    });
  }

  async createType(user: AuthUser, input: CreateLeaveTypeDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const code = input.code.toUpperCase();
      const duplicate = await tx.leaveType.findUnique({ where: { tenantId_code: { tenantId: user.tenantId, code } } });
      if (duplicate) throw conflict("LEAVE_TYPE_CODE_TAKEN", "A leave type with this code already exists");
      const leaveType = await tx.leaveType.create({ data: { ...input, code, tenantId: user.tenantId } });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "leave_type.created",
        entityType: "LeaveType",
        entityId: leaveType.id,
        after: { name: leaveType.name, code: leaveType.code, requiresApproval: leaveType.requiresApproval },
      });
      return leaveType;
    });
  }

  async updateType(user: AuthUser, id: string, input: UpdateLeaveTypeDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const existing = await tx.leaveType.findUnique({ where: { id } });
      if (!existing || existing.tenantId !== user.tenantId) throw notFound("LEAVE_TYPE_NOT_FOUND", "Leave type not found");
      if (input.code) {
        const code = input.code.toUpperCase();
        const duplicate = await tx.leaveType.findUnique({ where: { tenantId_code: { tenantId: user.tenantId, code } } });
        if (duplicate && duplicate.id !== id) throw conflict("LEAVE_TYPE_CODE_TAKEN", "A leave type with this code already exists");
      }
      const updated = await tx.leaveType.update({
        where: { id },
        data: { ...input, ...(input.code ? { code: input.code.toUpperCase() } : {}) },
      });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "leave_type.updated",
        entityType: "LeaveType",
        entityId: id,
        before: { name: existing.name, code: existing.code, requiresApproval: existing.requiresApproval },
        after: { name: updated.name, code: updated.code, requiresApproval: updated.requiresApproval },
      });
      return updated;
    });
  }

  async deleteType(user: AuthUser, id: string) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const existing = await tx.leaveType.findUnique({ where: { id } });
      if (!existing || existing.tenantId !== user.tenantId) throw notFound("LEAVE_TYPE_NOT_FOUND", "Leave type not found");
      const [policies, requests, balances] = await Promise.all([
        tx.leavePolicy.count({ where: { leaveTypeId: id } }),
        tx.leaveRequest.count({ where: { leaveTypeId: id } }),
        tx.leaveBalance.count({ where: { leaveTypeId: id } }),
      ]);
      if (policies > 0 || requests > 0 || balances > 0) {
        await tx.leaveType.update({ where: { id }, data: { isActive: false } });
        await this.audit.record(tx, {
          tenantId: user.tenantId,
          action: "leave_type.deactivated",
          entityType: "LeaveType",
          entityId: id,
          before: { name: existing.name, code: existing.code, isActive: existing.isActive },
          after: { isActive: false },
        });
        return { deleted: true, deactivated: true };
      }
      await tx.leaveType.delete({ where: { id } });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "leave_type.deleted",
        entityType: "LeaveType",
        entityId: id,
        before: { name: existing.name, code: existing.code },
      });
      return { deleted: true, deactivated: false };
    });
  }

  async listPolicies(user: AuthUser) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      return tx.leavePolicy.findMany({ where: { tenantId: user.tenantId }, orderBy: [{ leaveTypeId: "asc" }, { effectiveFrom: "desc" }] });
    });
  }

  async createPolicy(user: AuthUser, input: CreateLeavePolicyDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const leaveType = await tx.leaveType.findUnique({ where: { id: input.leaveTypeId } });
      if (!leaveType || leaveType.tenantId !== user.tenantId) throw badRequest("INVALID_LEAVE_TYPE", "Leave type not found");
      if (input.locationId) {
        const location = await tx.location.findUnique({ where: { id: input.locationId } });
        if (!location || location.tenantId !== user.tenantId) throw badRequest("INVALID_LOCATION", "Location not found");
      }
      if (input.effectiveTo && input.effectiveTo < input.effectiveFrom) {
        throw badRequest("INVALID_DATE_RANGE", "effectiveTo must be on or after effectiveFrom");
      }
      const policy = await tx.leavePolicy.create({
        data: {
          tenantId: user.tenantId,
          leaveTypeId: input.leaveTypeId,
          locationId: input.locationId ?? null,
          employmentType: input.employmentType as never,
          accrualMethod: input.accrualMethod,
          accrualFrequency: input.accrualFrequency,
          accrualRateDays: input.accrualRateDays,
          entitlementDays: input.entitlementDays,
          maxCarryOverDays: input.maxCarryOverDays,
          carryOverExpiryMonths: input.carryOverExpiryMonths,
          probationEligible: input.probationEligible,
          negativeBalanceAllowed: input.negativeBalanceAllowed,
          effectiveFrom: parseDateOnly(input.effectiveFrom),
          effectiveTo: input.effectiveTo ? parseDateOnly(input.effectiveTo) : null,
        },
      });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "leave_policy.created",
        entityType: "LeavePolicy",
        entityId: policy.id,
        after: { leaveTypeId: policy.leaveTypeId, effectiveFrom: input.effectiveFrom, entitlementDays: policy.entitlementDays.toString() },
      });
      return policy;
    });
  }

  async updatePolicy(user: AuthUser, id: string, input: UpdateLeavePolicyDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const existing = await tx.leavePolicy.findUnique({ where: { id } });
      if (!existing || existing.tenantId !== user.tenantId) throw notFound("LEAVE_POLICY_NOT_FOUND", "Leave policy not found");
      if (input.leaveTypeId) {
        const leaveType = await tx.leaveType.findUnique({ where: { id: input.leaveTypeId } });
        if (!leaveType || leaveType.tenantId !== user.tenantId) throw badRequest("INVALID_LEAVE_TYPE", "Leave type not found");
      }
      if (input.locationId) {
        const location = await tx.location.findUnique({ where: { id: input.locationId } });
        if (!location || location.tenantId !== user.tenantId) throw badRequest("INVALID_LOCATION", "Location not found");
      }
      const effectiveFrom = input.effectiveFrom ? parseDateOnly(input.effectiveFrom) : existing.effectiveFrom;
      const effectiveTo = input.effectiveTo !== undefined
        ? input.effectiveTo ? parseDateOnly(input.effectiveTo) : null
        : existing.effectiveTo;
      if (effectiveTo && effectiveTo < effectiveFrom) throw badRequest("INVALID_DATE_RANGE", "effectiveTo must be on or after effectiveFrom");
      const updated = await tx.leavePolicy.update({
        where: { id },
        data: {
          ...(input.leaveTypeId !== undefined ? { leaveTypeId: input.leaveTypeId } : {}),
          ...(input.locationId !== undefined ? { locationId: input.locationId } : {}),
          ...(input.employmentType !== undefined ? { employmentType: input.employmentType as never } : {}),
          ...(input.accrualMethod !== undefined ? { accrualMethod: input.accrualMethod } : {}),
          ...(input.accrualFrequency !== undefined ? { accrualFrequency: input.accrualFrequency } : {}),
          ...(input.accrualRateDays !== undefined ? { accrualRateDays: input.accrualRateDays } : {}),
          ...(input.entitlementDays !== undefined ? { entitlementDays: input.entitlementDays } : {}),
          ...(input.maxCarryOverDays !== undefined ? { maxCarryOverDays: input.maxCarryOverDays } : {}),
          ...(input.carryOverExpiryMonths !== undefined ? { carryOverExpiryMonths: input.carryOverExpiryMonths } : {}),
          ...(input.probationEligible !== undefined ? { probationEligible: input.probationEligible } : {}),
          ...(input.negativeBalanceAllowed !== undefined ? { negativeBalanceAllowed: input.negativeBalanceAllowed } : {}),
          ...(input.effectiveFrom !== undefined ? { effectiveFrom } : {}),
          ...(input.effectiveTo !== undefined ? { effectiveTo } : {}),
        },
      });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "leave_policy.updated",
        entityType: "LeavePolicy",
        entityId: id,
        before: { entitlementDays: existing.entitlementDays.toString(), accrualRateDays: existing.accrualRateDays.toString() },
        after: { entitlementDays: updated.entitlementDays.toString(), accrualRateDays: updated.accrualRateDays.toString() },
      });
      return updated;
    });
  }

  async deletePolicy(user: AuthUser, id: string) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const existing = await tx.leavePolicy.findUnique({ where: { id } });
      if (!existing || existing.tenantId !== user.tenantId) throw notFound("LEAVE_POLICY_NOT_FOUND", "Leave policy not found");
      await tx.leavePolicy.delete({ where: { id } });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "leave_policy.deleted",
        entityType: "LeavePolicy",
        entityId: id,
        before: { leaveTypeId: existing.leaveTypeId },
      });
      return { deleted: true };
    });
  }

  async balances(user: AuthUser, query: LeaveBalanceQueryDto) {
    if (
      !["leave:read_self", "leave:read_team", "leave:read_all", "leave:manage", "leave:request"].some((permission) =>
        user.permissions.includes(permission),
      )
    ) {
      throw forbidden("MISSING_PERMISSION", "Missing leave read permission");
    }
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const year = query.year ?? new Date().getUTCFullYear();
      let employeeIds: string[];
      if (query.employeeId) {
        const scope = await this.scopeIds(tx, user);
        if (scope !== null && !scope.includes(query.employeeId)) throw forbidden("EMPLOYEE_OUT_OF_SCOPE", "Employee is outside your data scope");
        employeeIds = [query.employeeId];
      } else if (user.employeeId) {
        employeeIds = [user.employeeId];
      } else {
        employeeIds = [];
      }
      if (employeeIds.length === 0) return [];
      const employees = await tx.employee.findMany({
        where: { tenantId: user.tenantId, id: { in: employeeIds }, deletedAt: null },
      });
      const leaveTypes = await tx.leaveType.findMany({ where: { tenantId: user.tenantId, isActive: true }, orderBy: { name: "asc" } });
      const typeById = new Map(leaveTypes.map((type) => [type.id, type]));
      for (const employee of employees) {
        for (const leaveType of leaveTypes) {
          await this.ensureBalance(tx, user.tenantId, employee, leaveType.id, year);
        }
      }
      const rows = await tx.leaveBalance.findMany({
        where: { tenantId: user.tenantId, employeeId: { in: employeeIds }, year },
        orderBy: [{ employeeId: "asc" }, { leaveTypeId: "asc" }],
      });
      const existingTypes = await tx.leaveType.findMany({
        where: { tenantId: user.tenantId, id: { in: [...new Set(rows.map((row) => row.leaveTypeId))] } },
      });
      for (const type of existingTypes) typeById.set(type.id, type);
      return rows.map((row) => ({
        ...row,
        availableDays: this.available(row).toFixed(2),
        leaveType: typeById.get(row.leaveTypeId)
          ? {
              id: row.leaveTypeId,
              name: typeById.get(row.leaveTypeId)!.name,
              code: typeById.get(row.leaveTypeId)!.code,
              color: typeById.get(row.leaveTypeId)!.color,
            }
          : null,
      }));
    });
  }

  private async workingDaysForRequest(
    tx: Prisma.TransactionClient,
    tenantId: string,
    employee: { workScheduleId: string | null; locationId: string | null },
    input: CreateLeaveRequestDto,
  ): Promise<WorkingDay[]> {
    const start = parseDateOnly(input.startDate);
    const end = parseDateOnly(input.endDate);
    if (input.startDate === input.endDate && input.startHalfDay && input.endHalfDay) {
      throw badRequest("INVALID_HALF_DAY", "A single-day leave cannot be both a morning and afternoon half-day");
    }
    let scheduleId = employee.workScheduleId;
    if (!scheduleId) {
      const defaultSchedule = await tx.workSchedule.findFirst({ where: { tenantId, isDefault: true } });
      scheduleId = defaultSchedule?.id ?? null;
    }
    const scheduleDays = scheduleId ? await tx.workScheduleDay.findMany({ where: { scheduleId } }) : [];
    const scheduleByDay = new Map(scheduleDays.map((day) => [day.dayOfWeek, day]));
    const holidays = await tx.holiday.findMany({ where: { tenantId } });
    const isHoliday = (date: Date): boolean => {
      for (const holiday of holidays) {
        if (holiday.locationId && holiday.locationId !== employee.locationId) continue;
        if (holiday.recurring) {
          if (holiday.date.getUTCMonth() === date.getUTCMonth() && holiday.date.getUTCDate() === date.getUTCDate()) return true;
        } else if (formatDateOnly(holiday.date) === formatDateOnly(date)) {
          return true;
        }
      }
      return false;
    };
    const working: WorkingDay[] = [];
    for (const date of eachDate(start, end)) {
      const day = scheduleByDay.get(date.getUTCDay());
      const works = scheduleDays.length > 0 ? Boolean(day?.isWorkingDay) : ![0, 6].includes(date.getUTCDay());
      if (!works || isHoliday(date)) continue;
      const dateStr = formatDateOnly(date);
      let portion: WorkingDay["portion"] = "FULL";
      if (dateStr === input.startDate && input.startHalfDay) portion = "MORNING";
      else if (dateStr === input.endDate && input.endHalfDay) portion = "AFTERNOON";
      working.push({ date, portion, days: portion === "FULL" ? 1 : 0.5 });
    }
    return working;
  }

  async createRequest(user: AuthUser, input: CreateLeaveRequestDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      if (!user.employeeId) throw badRequest("EMPLOYEE_REQUIRED", "No employee profile is linked to your account");
      const employee = await tx.employee.findUnique({ where: { id: user.employeeId } });
      if (!employee || employee.tenantId !== user.tenantId || employee.deletedAt) throw notFound("EMPLOYEE_NOT_FOUND", "Employee not found");
      if (employee.status === "TERMINATED") throw badRequest("EMPLOYEE_TERMINATED", "Terminated employees cannot request leave");
      const leaveType = await tx.leaveType.findUnique({ where: { id: input.leaveTypeId } });
      if (!leaveType || leaveType.tenantId !== user.tenantId || !leaveType.isActive) {
        throw badRequest("INVALID_LEAVE_TYPE", "Leave type not found or inactive");
      }
      if ((input.startHalfDay || input.endHalfDay) && !leaveType.allowHalfDay) {
        throw badRequest("HALF_DAY_NOT_ALLOWED", "Half-day leave is not allowed for this leave type");
      }
      const overlapping = await tx.leaveRequest.findFirst({
        where: {
          tenantId: user.tenantId,
          employeeId: employee.id,
          status: { in: ["PENDING", "APPROVED"] },
          startDate: { lte: parseDateOnly(input.endDate) },
          endDate: { gte: parseDateOnly(input.startDate) },
        },
      });
      if (overlapping) throw conflict("LEAVE_OVERLAP", "You already have a pending or approved leave request overlapping these dates");
      const working = await this.workingDaysForRequest(tx, user.tenantId, employee, input);
      if (working.length === 0) throw badRequest("NO_WORKING_DAYS", "The selected period contains no working days");
      const startYear = parseDateOnly(input.startDate).getUTCFullYear();
      const endYear = parseDateOnly(input.endDate).getUTCFullYear();
      if (endYear - startYear > 1) throw badRequest("LEAVE_RANGE_TOO_LONG", "Leave requests may span at most two calendar years");
      const daysByYear = new Map<number, number>();
      for (const day of working) {
        const year = day.date.getUTCFullYear();
        daysByYear.set(year, round2((daysByYear.get(year) ?? 0) + day.days));
      }
      for (const [year, days] of daysByYear) {
        const policy = await this.findPolicy(tx, user.tenantId, employee, leaveType.id, year);
        const balance = await this.ensureBalance(tx, user.tenantId, employee, leaveType.id, year);
        if (policy && !policy.negativeBalanceAllowed && this.available(balance) < days) {
          throw conflict("INSUFFICIENT_LEAVE_BALANCE", `Insufficient ${leaveType.name} balance for ${year}`);
        }
      }
      const totalDays = round2(working.reduce((sum, day) => sum + day.days, 0));
      const request = await tx.leaveRequest.create({
        data: {
          tenantId: user.tenantId,
          employeeId: employee.id,
          leaveTypeId: leaveType.id,
          startDate: parseDateOnly(input.startDate),
          endDate: parseDateOnly(input.endDate),
          startHalfDay: input.startHalfDay,
          endHalfDay: input.endHalfDay,
          totalDays: totalDays.toFixed(2),
          reason: input.reason,
          handoverNote: input.handoverNote,
          status: "PENDING",
          currentApproverEmployeeId: employee.managerEmployeeId,
        },
      });
      await tx.leaveRequestDay.createMany({
        data: working.map((day) => ({
          tenantId: user.tenantId,
          leaveRequestId: request.id,
          date: day.date,
          portion: day.portion as never,
          days: day.days.toFixed(2),
        })),
      });
      await tx.leaveApproval.create({
        data: {
          tenantId: user.tenantId,
          leaveRequestId: request.id,
          approverEmployeeId: employee.managerEmployeeId,
          decision: "PENDING",
        },
      });
      for (const [year, days] of daysByYear) {
        const balance = await this.ensureBalance(tx, user.tenantId, employee, leaveType.id, year);
        await tx.leaveBalance.update({
          where: { id: balance.id },
          data: { pendingDays: round2(num(balance.pendingDays) + days).toFixed(2) },
        });
        await tx.leaveLedger.create({
          data: {
            tenantId: user.tenantId,
            employeeId: employee.id,
            leaveTypeId: leaveType.id,
            date: parseDateOnly(input.startDate),
            deltaDays: (-days).toFixed(2),
            entryType: "REQUEST",
            referenceType: "leave_request",
            referenceId: request.id,
            note: `Leave request submitted for ${year}`,
            createdByUserId: user.userId,
          },
        });
      }
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "leave.requested",
        entityType: "LeaveRequest",
        entityId: request.id,
        after: {
          employeeId: employee.id,
          leaveTypeId: leaveType.id,
          startDate: input.startDate,
          endDate: input.endDate,
          totalDays,
        },
      });
      return {
        ...request,
        days: working.map((day) => ({ date: formatDateOnly(day.date), portion: day.portion, days: day.days })),
      };
    });
  }

  async listRequests(user: AuthUser, query: LeaveListQueryDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const scope = await this.scopeIds(tx, user);
      const { skip, take, page, pageSize } = pageArgs(query);
      const and: Prisma.LeaveRequestWhereInput[] = [{ tenantId: user.tenantId }];
      if (scope !== null) and.push({ employeeId: { in: scope } });
      if (query.employeeId) {
        if (scope !== null && !scope.includes(query.employeeId)) throw forbidden("EMPLOYEE_OUT_OF_SCOPE", "Employee is outside your data scope");
        and.push({ employeeId: query.employeeId });
      }
      if (query.status) and.push({ status: query.status as never });
      if (query.leaveTypeId) and.push({ leaveTypeId: query.leaveTypeId });
      if (query.from) and.push({ endDate: { gte: parseDateOnly(query.from) } });
      if (query.to) and.push({ startDate: { lte: parseDateOnly(query.to) } });
      if (query.search) {
        and.push({ reason: { contains: query.search, mode: "insensitive" } });
      }
      const where: Prisma.LeaveRequestWhereInput = { AND: and };
      const [rows, total] = await Promise.all([
        tx.leaveRequest.findMany({ where, orderBy: { createdAt: "desc" }, skip, take }),
        tx.leaveRequest.count({ where }),
      ]);
      const [employees, types] = await Promise.all([
        rows.length
          ? tx.employee.findMany({
              where: { id: { in: [...new Set(rows.map((row) => row.employeeId))] } },
              select: { id: true, firstName: true, lastName: true, employeeNumber: true },
            })
          : [],
        rows.length
          ? tx.leaveType.findMany({ where: { id: { in: [...new Set(rows.map((row) => row.leaveTypeId))] } } })
          : [],
      ]);
      const empById = new Map(employees.map((employee) => [employee.id, employee]));
      const typeById = new Map(types.map((type) => [type.id, type]));
      return paginated(
        rows.map((row) => ({
          ...row,
          employee: empById.get(row.employeeId) ?? null,
          leaveType: typeById.get(row.leaveTypeId) ?? null,
        })),
        total,
        page,
        pageSize,
      );
    });
  }

  async getRequest(user: AuthUser, id: string) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const request = await tx.leaveRequest.findUnique({ where: { id } });
      if (!request || request.tenantId !== user.tenantId) throw notFound("LEAVE_REQUEST_NOT_FOUND", "Leave request not found");
      const scope = await this.scopeIds(tx, user);
      if (scope !== null && !scope.includes(request.employeeId)) throw forbidden("EMPLOYEE_OUT_OF_SCOPE", "Request is outside your data scope");
      const [days, approvals, employee, leaveType] = await Promise.all([
        tx.leaveRequestDay.findMany({ where: { leaveRequestId: id }, orderBy: { date: "asc" } }),
        tx.leaveApproval.findMany({ where: { leaveRequestId: id }, orderBy: { createdAt: "asc" } }),
        tx.employee.findUnique({
          where: { id: request.employeeId },
          select: { id: true, firstName: true, lastName: true, employeeNumber: true },
        }),
        tx.leaveType.findUnique({ where: { id: request.leaveTypeId } }),
      ]);
      return { ...request, days, approvals, employee, leaveType };
    });
  }

  private async daysByYear(tx: Prisma.TransactionClient, requestId: string): Promise<Map<number, number>> {
    const days = await tx.leaveRequestDay.findMany({ where: { leaveRequestId: requestId } });
    const map = new Map<number, number>();
    for (const day of days) {
      const year = day.date.getUTCFullYear();
      map.set(year, round2((map.get(year) ?? 0) + num(day.days)));
    }
    return map;
  }

  async decideRequest(user: AuthUser, id: string, input: LeaveDecisionDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const request = await tx.leaveRequest.findUnique({ where: { id } });
      if (!request || request.tenantId !== user.tenantId) throw notFound("LEAVE_REQUEST_NOT_FOUND", "Leave request not found");
      if (request.status !== "PENDING") throw conflict("LEAVE_REQUEST_NOT_PENDING", "This leave request has already been decided");
      if (user.employeeId === request.employeeId && !user.permissions.includes("leave:manage")) {
        throw forbidden("SELF_APPROVAL_FORBIDDEN", "You cannot approve your own leave request");
      }
      if (!user.permissions.includes("leave:approve")) throw forbidden("MISSING_PERMISSION", "Missing permission: leave:approve");
      if (user.permissions.includes("leave:read_all") === false && user.permissions.includes("leave:manage") === false) {
        await this.access.assertVisible(tx, user, request.employeeId);
      }
      const employee = await tx.employee.findUnique({ where: { id: request.employeeId } });
      if (!employee) throw notFound("EMPLOYEE_NOT_FOUND", "Employee not found");
      const byYear = await this.daysByYear(tx, request.id);
      const now = new Date();
      if (input.decision === "APPROVED") {
        for (const [year, days] of byYear) {
          const balance = await this.ensureBalance(tx, user.tenantId, employee, request.leaveTypeId, year);
          const pending = Math.max(0, round2(num(balance.pendingDays) - days));
          await tx.leaveBalance.update({
            where: { id: balance.id },
            data: {
              pendingDays: pending.toFixed(2),
              usedDays: round2(num(balance.usedDays) + days).toFixed(2),
            },
          });
        }
      } else {
        for (const [year, days] of byYear) {
          const balance = await this.ensureBalance(tx, user.tenantId, employee, request.leaveTypeId, year);
          await tx.leaveBalance.update({
            where: { id: balance.id },
            data: { pendingDays: Math.max(0, round2(num(balance.pendingDays) - days)).toFixed(2) },
          });
        }
      }
      const approvals = await tx.leaveApproval.findMany({ where: { leaveRequestId: id } });
      const pendingApproval = approvals.find((approval) => approval.decision === "PENDING") ?? approvals[0];
      if (pendingApproval) {
        await tx.leaveApproval.update({
          where: { id: pendingApproval.id },
          data: {
            decision: input.decision,
            approverEmployeeId: user.employeeId,
            approverUserId: user.userId,
            note: input.note,
          },
        });
      } else {
        await tx.leaveApproval.create({
          data: {
            tenantId: user.tenantId,
            leaveRequestId: id,
            approverEmployeeId: user.employeeId,
            approverUserId: user.userId,
            decision: input.decision,
            note: input.note,
          },
        });
      }
      const updated = await tx.leaveRequest.update({
        where: { id },
        data: {
          status: input.decision,
          decidedAt: now,
          currentApproverEmployeeId: null,
        },
      });
      for (const [year, days] of byYear) {
        await tx.leaveLedger.create({
          data: {
            tenantId: user.tenantId,
            employeeId: request.employeeId,
            leaveTypeId: request.leaveTypeId,
            date: request.startDate,
            deltaDays: input.decision === "REJECTED" ? days.toFixed(2) : "0.00",
            entryType: input.decision === "APPROVED" ? "APPROVAL" : "REJECTION",
            referenceType: "leave_request",
            referenceId: request.id,
            note: input.note ?? `${input.decision} for ${year}`,
            createdByUserId: user.userId,
          },
        });
      }
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: input.decision === "APPROVED" ? "leave.approved" : "leave.rejected",
        entityType: "LeaveRequest",
        entityId: id,
        before: { status: request.status },
        after: { status: updated.status, note: input.note },
      });
      return updated;
    });
  }

  async cancelRequest(user: AuthUser, id: string) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const request = await tx.leaveRequest.findUnique({ where: { id } });
      if (!request || request.tenantId !== user.tenantId) throw notFound("LEAVE_REQUEST_NOT_FOUND", "Leave request not found");
      if (request.employeeId !== user.employeeId && !user.permissions.includes("leave:manage")) {
        throw forbidden("LEAVE_CANCEL_FORBIDDEN", "You can only cancel your own leave requests");
      }
      if (!user.permissions.includes("leave:request") && !user.permissions.includes("leave:manage")) {
        throw forbidden("MISSING_PERMISSION", "Missing permission: leave:request");
      }
      if (request.status === "CANCELLED" || request.status === "REJECTED") {
        throw conflict("LEAVE_REQUEST_ALREADY_CLOSED", "This leave request is already closed");
      }
      const employee = await tx.employee.findUnique({ where: { id: request.employeeId } });
      if (!employee) throw notFound("EMPLOYEE_NOT_FOUND", "Employee not found");
      const byYear = await this.daysByYear(tx, request.id);
      for (const [year, days] of byYear) {
        const balance = await this.ensureBalance(tx, user.tenantId, employee, request.leaveTypeId, year);
        if (request.status === "PENDING") {
          await tx.leaveBalance.update({
            where: { id: balance.id },
            data: { pendingDays: Math.max(0, round2(num(balance.pendingDays) - days)).toFixed(2) },
          });
        } else {
          await tx.leaveBalance.update({
            where: { id: balance.id },
            data: { usedDays: Math.max(0, round2(num(balance.usedDays) - days)).toFixed(2) },
          });
        }
      }
      const updated = await tx.leaveRequest.update({
        where: { id },
        data: { status: "CANCELLED", cancelledAt: new Date(), currentApproverEmployeeId: null },
      });
      for (const [year, days] of byYear) {
        await tx.leaveLedger.create({
          data: {
            tenantId: user.tenantId,
            employeeId: request.employeeId,
            leaveTypeId: request.leaveTypeId,
            date: request.startDate,
            deltaDays: days.toFixed(2),
            entryType: "CANCELLATION",
            referenceType: "leave_request",
            referenceId: request.id,
            note: `Leave request cancelled for ${year}`,
            createdByUserId: user.userId,
          },
        });
      }
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "leave.cancelled",
        entityType: "LeaveRequest",
        entityId: id,
        before: { status: request.status },
        after: { status: updated.status },
      });
      return updated;
    });
  }
}
