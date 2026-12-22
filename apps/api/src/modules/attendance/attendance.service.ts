import { Injectable } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { AccessService } from "../../common/access.service";
import { AuditService } from "../../common/audit.service";
import type { AuthUser } from "../../common/decorators";
import type {
  AttendanceAdjustmentDecisionDto,
  AttendanceAdjustmentDto,
  AttendanceCheckInDto,
  AttendanceCheckOutDto,
  AttendanceListQueryDto,
  PaginationQueryDto,
} from "../../common/dto";
import { badRequest, conflict, forbidden, notFound } from "../../common/errors";
import { pageArgs, paginated } from "../../common/pagination";
import { TenantPrismaService } from "../../common/prisma/tenant-prisma.service";
import { addDays, formatDateOnly, parseDateOnly } from "../../common/utils";

function dayOnly(date: Date): Date {
  return parseDateOnly(formatDateOnly(date));
}

function minutesOfDay(hhmm: string): number {
  const [h, m] = hhmm.split(":").map((part) => Number(part));
  return (h ?? 0) * 60 + (m ?? 0);
}

@Injectable()
export class AttendanceService {
  constructor(
    private readonly tenantPrisma: TenantPrismaService,
    private readonly audit: AuditService,
    private readonly access: AccessService,
  ) {}

  private hasAny(user: AuthUser, permissions: string[]): boolean {
    return permissions.some((permission) => user.permissions.includes(permission));
  }

  private async resolveTargetEmployee(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    inputEmployeeId?: string,
  ): Promise<{ id: string; workScheduleId: string | null; managerEmployeeId: string | null; userId: string | null }> {
    const wantsOther = Boolean(inputEmployeeId && inputEmployeeId !== user.employeeId);
    if (wantsOther && !user.permissions.includes("attendance:manage")) {
      throw forbidden("MISSING_PERMISSION", "Missing permission: attendance:manage");
    }
    const employeeId = inputEmployeeId ?? user.employeeId;
    if (!employeeId) throw badRequest("EMPLOYEE_REQUIRED", "No employee profile is linked to your account");
    const employee = await tx.employee.findUnique({ where: { id: employeeId } });
    if (!employee || employee.tenantId !== user.tenantId || employee.deletedAt) {
      throw notFound("EMPLOYEE_NOT_FOUND", "Employee not found");
    }
    if (employee.status === "TERMINATED" || employee.status === "DRAFT") {
      throw badRequest("EMPLOYEE_NOT_ACTIVE", "Attendance cannot be recorded for an inactive employee");
    }
    if (wantsOther) await this.access.assertVisible(tx, user, employeeId);
    return {
      id: employee.id,
      workScheduleId: employee.workScheduleId,
      managerEmployeeId: employee.managerEmployeeId,
      userId: employee.userId,
    };
  }

  private async scheduledMinutes(
    tx: Prisma.TransactionClient,
    scheduleId: string | null,
    date: Date,
  ): Promise<{ scheduled: number; working: boolean; start: number | null }> {
    if (!scheduleId) return { scheduled: 0, working: false, start: null };
    const day = await tx.workScheduleDay.findUnique({
      where: { scheduleId_dayOfWeek: { scheduleId, dayOfWeek: date.getUTCDay() } },
    });
    if (!day || !day.isWorkingDay) return { scheduled: 0, working: false, start: null };
    const start = minutesOfDay(day.startTime);
    const end = minutesOfDay(day.endTime);
    return { scheduled: Math.max(0, end - start - day.breakMinutes), working: true, start };
  }

  private async refreshDailySummary(
    tx: Prisma.TransactionClient,
    tenantId: string,
    employeeId: string,
    checkInAt: Date,
    checkOutAt: Date | null,
    scheduleId: string | null,
    statusOverride?: "ADJUSTED",
  ): Promise<void> {
    const date = dayOnly(checkInAt);
    const workedMinutes = checkOutAt ? Math.max(0, Math.floor((checkOutAt.getTime() - checkInAt.getTime()) / 60_000)) : 0;
    const scheduled = await this.scheduledMinutes(tx, scheduleId, date);
    const overtimeMinutes = scheduled.scheduled > 0 ? Math.max(0, workedMinutes - scheduled.scheduled) : 0;
    const checkInMinutes = checkInAt.getUTCHours() * 60 + checkInAt.getUTCMinutes();
    const late = Boolean(scheduled.working && scheduled.start !== null && checkInMinutes > scheduled.start + 5);
    const status = statusOverride === "ADJUSTED" ? "PRESENT" : scheduled.working ? (late ? "LATE" : "PRESENT") : "REST_DAY";
    await tx.attendanceDailySummary.upsert({
      where: { tenantId_employeeId_date: { tenantId, employeeId, date } },
      update: { scheduledMinutes: scheduled.scheduled, workedMinutes, overtimeMinutes, status },
      create: { tenantId, employeeId, date, scheduledMinutes: scheduled.scheduled, workedMinutes, overtimeMinutes, status },
    });
  }

  async checkIn(user: AuthUser, input: AttendanceCheckInDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const employee = await this.resolveTargetEmployee(tx, user, input.employeeId);
      const active = await tx.attendanceSession.findFirst({ where: { employeeId: employee.id, status: "ACTIVE" } });
      if (active) throw conflict("ACTIVE_ATTENDANCE_EXISTS", "An active attendance session already exists for this employee");
      const now = new Date();
      const source = input.employeeId && input.employeeId !== user.employeeId ? input.source : "WEB";
      const session = await tx.attendanceSession.create({
        data: {
          tenantId: user.tenantId,
          employeeId: employee.id,
          scheduleId: employee.workScheduleId,
          checkInAt: now,
          status: "ACTIVE",
          source,
          notes: input.notes,
          createdByUserId: user.userId,
        },
      });
      await this.refreshDailySummary(tx, user.tenantId, employee.id, now, null, employee.workScheduleId);
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "attendance.checked_in",
        entityType: "AttendanceSession",
        entityId: session.id,
        after: { employeeId: employee.id, checkInAt: now.toISOString(), source },
      });
      return session;
    });
  }

  async checkOut(user: AuthUser, input: AttendanceCheckOutDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const employee = await this.resolveTargetEmployee(tx, user, input.employeeId);
      const active = await tx.attendanceSession.findFirst({
        where: { employeeId: employee.id, status: "ACTIVE" },
        orderBy: { checkInAt: "desc" },
      });
      if (!active) throw badRequest("NO_ACTIVE_ATTENDANCE", "No active attendance session to check out from");
      const now = new Date();
      if (now.getTime() <= active.checkInAt.getTime()) throw badRequest("INVALID_CHECKOUT_TIME", "Check-out must be after check-in");
      const workedMinutes = Math.floor((now.getTime() - active.checkInAt.getTime()) / 60_000);
      const scheduled = await this.scheduledMinutes(tx, active.scheduleId ?? employee.workScheduleId, dayOnly(active.checkInAt));
      const overtimeMinutes = scheduled.scheduled > 0 ? Math.max(0, workedMinutes - scheduled.scheduled) : 0;
      const updated = await tx.attendanceSession.update({
        where: { id: active.id },
        data: {
          checkOutAt: now,
          status: "COMPLETED",
          workedMinutes,
          overtimeMinutes,
          ...(input.notes ? { notes: input.notes } : {}),
        },
      });
      await this.refreshDailySummary(tx, user.tenantId, employee.id, active.checkInAt, now, active.scheduleId ?? employee.workScheduleId);
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "attendance.checked_out",
        entityType: "AttendanceSession",
        entityId: active.id,
        after: { employeeId: employee.id, checkOutAt: now.toISOString(), workedMinutes, overtimeMinutes },
      });
      return updated;
    });
  }

  async list(user: AuthUser, query: AttendanceListQueryDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      if (!this.hasAny(user, ["attendance:read_self", "attendance:read_team", "attendance:read_all", "attendance:manage"])) {
        throw forbidden("MISSING_PERMISSION", "Missing attendance read permission");
      }
      const { skip, take, page, pageSize } = pageArgs(query);
      const scopeIds = await this.scopeIds(tx, user);
      if (query.employeeId) {
        if (scopeIds !== null && !scopeIds.includes(query.employeeId)) throw forbidden("EMPLOYEE_OUT_OF_SCOPE", "Employee is outside your data scope");
      }
      const and: Prisma.AttendanceSessionWhereInput[] = [{ tenantId: user.tenantId }];
      if (scopeIds !== null) and.push({ employeeId: { in: scopeIds } });
      if (query.employeeId) and.push({ employeeId: query.employeeId });
      if (query.status) and.push({ status: query.status as never });
      if (query.from) and.push({ checkInAt: { gte: parseDateOnly(query.from) } });
      if (query.to) and.push({ checkInAt: { lt: addDays(parseDateOnly(query.to), 1) } });
      if (query.search) {
        const matches = await tx.employee.findMany({
          where: {
            tenantId: user.tenantId,
            OR: [
              { firstName: { contains: query.search, mode: "insensitive" } },
              { lastName: { contains: query.search, mode: "insensitive" } },
              { employeeNumber: { contains: query.search, mode: "insensitive" } },
            ],
          },
          select: { id: true },
        });
        and.push({ employeeId: { in: matches.map((match) => match.id) } });
      }
      const where: Prisma.AttendanceSessionWhereInput = { AND: and };
      const [rows, total] = await Promise.all([
        tx.attendanceSession.findMany({ where, orderBy: { checkInAt: "desc" }, skip, take }),
        tx.attendanceSession.count({ where }),
      ]);
      const employees = rows.length
        ? await tx.employee.findMany({
            where: { id: { in: [...new Set(rows.map((row) => row.employeeId))] } },
            select: { id: true, firstName: true, lastName: true, employeeNumber: true },
          })
        : [];
      const byId = new Map(employees.map((employee) => [employee.id, employee]));
      return paginated(
        rows.map((row) => ({ ...row, employee: byId.get(row.employeeId) ?? null })),
        total,
        page,
        pageSize,
      );
    });
  }

  private async scopeIds(tx: Prisma.TransactionClient, user: AuthUser): Promise<string[] | null> {
    if (user.permissions.includes("attendance:read_all") || user.permissions.includes("attendance:manage")) return null;
    if (user.permissions.includes("attendance:read_team")) return this.access.visibleEmployeeIds(tx, user);
    if (user.permissions.includes("attendance:read_self")) return user.employeeId ? [user.employeeId] : [];
    return [];
  }

  async today(user: AuthUser) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      if (!user.employeeId) return { activeSession: null, summary: null };
      const date = dayOnly(new Date());
      const [activeSession, summary] = await Promise.all([
        tx.attendanceSession.findFirst({ where: { employeeId: user.employeeId, status: "ACTIVE" }, orderBy: { checkInAt: "desc" } }),
        tx.attendanceDailySummary.findUnique({
          where: { tenantId_employeeId_date: { tenantId: user.tenantId, employeeId: user.employeeId, date } },
        }),
      ]);
      return { activeSession, summary };
    });
  }

  async summaries(user: AuthUser, query: AttendanceListQueryDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const scopeIds = await this.scopeIds(tx, user);
      const { skip, take, page, pageSize } = pageArgs(query);
      const and: Prisma.AttendanceDailySummaryWhereInput[] = [{ tenantId: user.tenantId }];
      if (scopeIds !== null) and.push({ employeeId: { in: scopeIds } });
      if (query.employeeId) {
        if (scopeIds !== null && !scopeIds.includes(query.employeeId)) throw forbidden("EMPLOYEE_OUT_OF_SCOPE", "Employee is outside your data scope");
        and.push({ employeeId: query.employeeId });
      }
      if (query.from) and.push({ date: { gte: parseDateOnly(query.from) } });
      if (query.to) and.push({ date: { lte: parseDateOnly(query.to) } });
      const where: Prisma.AttendanceDailySummaryWhereInput = { AND: and };
      const [rows, total] = await Promise.all([
        tx.attendanceDailySummary.findMany({ where, orderBy: { date: "desc" }, skip, take }),
        tx.attendanceDailySummary.count({ where }),
      ]);
      return paginated(rows, total, page, pageSize);
    });
  }

  async requestAdjustment(user: AuthUser, input: AttendanceAdjustmentDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const employee = await this.resolveTargetEmployee(tx, user, input.employeeId);
      const checkIn = new Date(input.requestedCheckInAt);
      const checkOut = new Date(input.requestedCheckOutAt);
      if (checkOut.getTime() <= checkIn.getTime()) throw badRequest("INVALID_TIME_RANGE", "Check-out must be after check-in");
      const date = parseDateOnly(input.date);
      if (formatDateOnly(checkIn) !== input.date || formatDateOnly(checkOut) !== input.date) {
        throw badRequest("DATE_MISMATCH", "Requested times must fall on the adjustment date");
      }
      const adjustment = await tx.attendanceAdjustment.create({
        data: {
          tenantId: user.tenantId,
          employeeId: employee.id,
          date,
          requestedCheckInAt: checkIn,
          requestedCheckOutAt: checkOut,
          reason: input.reason,
        },
      });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "attendance.adjustment_requested",
        entityType: "AttendanceAdjustment",
        entityId: adjustment.id,
        after: { employeeId: employee.id, date: input.date, requestedCheckInAt: input.requestedCheckInAt, requestedCheckOutAt: input.requestedCheckOutAt },
      });
      return adjustment;
    });
  }

  async listAdjustments(user: AuthUser, query: PaginationQueryDto, status?: string) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const scopeIds = await this.scopeIds(tx, user);
      const { skip, take, page, pageSize } = pageArgs(query);
      const where: Prisma.AttendanceAdjustmentWhereInput = {
        tenantId: user.tenantId,
        ...(scopeIds !== null ? { employeeId: { in: scopeIds } } : {}),
        ...(status ? { status: status as never } : {}),
      };
      const [rows, total] = await Promise.all([
        tx.attendanceAdjustment.findMany({ where, orderBy: { createdAt: "desc" }, skip, take }),
        tx.attendanceAdjustment.count({ where }),
      ]);
      return paginated(rows, total, page, pageSize);
    });
  }

  async decideAdjustment(user: AuthUser, id: string, input: AttendanceAdjustmentDecisionDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const adjustment = await tx.attendanceAdjustment.findUnique({ where: { id } });
      if (!adjustment || adjustment.tenantId !== user.tenantId) throw notFound("ADJUSTMENT_NOT_FOUND", "Attendance adjustment not found");
      if (adjustment.status !== "PENDING") throw conflict("ADJUSTMENT_ALREADY_DECIDED", "This adjustment has already been decided");
      await this.access.assertVisible(tx, user, adjustment.employeeId);
      if (input.decision === "APPROVED") {
        const employee = await tx.employee.findUnique({ where: { id: adjustment.employeeId } });
        if (!employee || employee.deletedAt) throw notFound("EMPLOYEE_NOT_FOUND", "Employee not found");
        const workedMinutes = Math.max(
          0,
          Math.floor((adjustment.requestedCheckOutAt.getTime() - adjustment.requestedCheckInAt.getTime()) / 60_000),
        );
        const scheduled = await this.scheduledMinutes(tx, employee.workScheduleId, adjustment.date);
        const overtimeMinutes = scheduled.scheduled > 0 ? Math.max(0, workedMinutes - scheduled.scheduled) : 0;
        await tx.attendanceSession.create({
          data: {
            tenantId: user.tenantId,
            employeeId: employee.id,
            scheduleId: employee.workScheduleId,
            checkInAt: adjustment.requestedCheckInAt,
            checkOutAt: adjustment.requestedCheckOutAt,
            status: "ADJUSTED",
            source: "MANUAL",
            workedMinutes,
            overtimeMinutes,
            notes: `Approved adjustment: ${adjustment.reason}`,
            createdByUserId: user.userId,
          },
        });
        await this.refreshDailySummary(
          tx,
          user.tenantId,
          employee.id,
          adjustment.requestedCheckInAt,
          adjustment.requestedCheckOutAt,
          employee.workScheduleId,
          "ADJUSTED",
        );
        await tx.attendanceAdjustment.update({
          where: { id },
          data: {
            status: "APPROVED",
            reviewedByUserId: user.userId,
            reviewedAt: new Date(),
            reviewNote: input.note,
          },
        });
      } else {
        await tx.attendanceAdjustment.update({
          where: { id },
          data: {
            status: "REJECTED",
            reviewedByUserId: user.userId,
            reviewedAt: new Date(),
            reviewNote: input.note,
          },
        });
      }
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "attendance.adjustment_decided",
        entityType: "AttendanceAdjustment",
        entityId: id,
        before: { status: adjustment.status },
        after: { status: input.decision, note: input.note },
      });
      return tx.attendanceAdjustment.findUnique({ where: { id } });
    });
  }
}
