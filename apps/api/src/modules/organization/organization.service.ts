import { Injectable } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { AuditService } from "../../common/audit.service";
import type { AuthUser } from "../../common/decorators";
import type {
  CreateDepartmentDto,
  CreateHolidayDto,
  CreateLocationDto,
  CreatePositionDto,
  CreateScheduleDto,
  OrganizationListQueryDto,
  UpdateDepartmentDto,
  UpdateHolidayDto,
  UpdateLocationDto,
  UpdatePositionDto,
  UpdateScheduleDto,
} from "../../common/dto";
import { badRequest, conflict, notFound } from "../../common/errors";
import { pageArgs, paginated } from "../../common/pagination";
import { TenantPrismaService } from "../../common/prisma/tenant-prisma.service";
import { parseDateOnly } from "../../common/utils";

@Injectable()
export class OrganizationService {
  constructor(
    private readonly tenantPrisma: TenantPrismaService,
    private readonly audit: AuditService,
  ) {}

  async listLocations(user: AuthUser, query: OrganizationListQueryDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const { skip, take, page, pageSize } = pageArgs(query);
      const where: Prisma.LocationWhereInput = {
        tenantId: user.tenantId,
        ...(query.search
          ? {
              OR: [
                { name: { contains: query.search, mode: "insensitive" } },
                { code: { contains: query.search, mode: "insensitive" } },
                { city: { contains: query.search, mode: "insensitive" } },
              ],
            }
          : {}),
      };
      const [rows, total] = await Promise.all([
        tx.location.findMany({ where, orderBy: { name: "asc" }, skip, take }),
        tx.location.count({ where }),
      ]);
      return paginated(rows, total, page, pageSize);
    });
  }

  async createLocation(user: AuthUser, input: CreateLocationDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const code = input.code.toUpperCase();
      const duplicate = await tx.location.findUnique({ where: { tenantId_code: { tenantId: user.tenantId, code } } });
      if (duplicate) throw conflict("LOCATION_CODE_TAKEN", "A location with this code already exists");
      const location = await tx.location.create({ data: { ...input, code, tenantId: user.tenantId } });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "location.created",
        entityType: "Location",
        entityId: location.id,
        after: { name: location.name, code: location.code, timezone: location.timezone },
      });
      return location;
    });
  }

  async updateLocation(user: AuthUser, id: string, input: UpdateLocationDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const existing = await tx.location.findUnique({ where: { id } });
      if (!existing || existing.tenantId !== user.tenantId) throw notFound("LOCATION_NOT_FOUND", "Location not found");
      if (input.code) {
        const code = input.code.toUpperCase();
        const duplicate = await tx.location.findUnique({ where: { tenantId_code: { tenantId: user.tenantId, code } } });
        if (duplicate && duplicate.id !== id) throw conflict("LOCATION_CODE_TAKEN", "A location with this code already exists");
      }
      const updated = await tx.location.update({
        where: { id },
        data: { ...input, ...(input.code ? { code: input.code.toUpperCase() } : {}) },
      });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "location.updated",
        entityType: "Location",
        entityId: id,
        before: { name: existing.name, code: existing.code, timezone: existing.timezone },
        after: { name: updated.name, code: updated.code, timezone: updated.timezone },
      });
      return updated;
    });
  }

  async deleteLocation(user: AuthUser, id: string) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const existing = await tx.location.findUnique({ where: { id } });
      if (!existing || existing.tenantId !== user.tenantId) throw notFound("LOCATION_NOT_FOUND", "Location not found");
      const employees = await tx.employee.count({ where: { locationId: id, deletedAt: null } });
      if (employees > 0) throw conflict("LOCATION_IN_USE", "Location is assigned to employees");
      await tx.location.delete({ where: { id } });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "location.deleted",
        entityType: "Location",
        entityId: id,
        before: { name: existing.name, code: existing.code },
      });
      return { deleted: true };
    });
  }

  async listDepartments(user: AuthUser, query: OrganizationListQueryDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const { skip, take, page, pageSize } = pageArgs(query);
      const where: Prisma.DepartmentWhereInput = {
        tenantId: user.tenantId,
        ...(query.parentId ? { parentId: query.parentId } : {}),
        ...(query.search
          ? {
              OR: [
                { name: { contains: query.search, mode: "insensitive" } },
                { code: { contains: query.search, mode: "insensitive" } },
              ],
            }
          : {}),
      };
      const [rows, total] = await Promise.all([
        tx.department.findMany({ where, orderBy: { name: "asc" }, skip, take }),
        tx.department.count({ where }),
      ]);
      const counts = await tx.employee.groupBy({
        by: ["departmentId"],
        where: { tenantId: user.tenantId, deletedAt: null, departmentId: { in: rows.map((row) => row.id) } },
        _count: { _all: true },
      });
      const countByDept = new Map(counts.map((row) => [row.departmentId, row._count._all]));
      return paginated(
        rows.map((row) => ({ ...row, employeeCount: countByDept.get(row.id) ?? 0 })),
        total,
        page,
        pageSize,
      );
    });
  }

  async createDepartment(user: AuthUser, input: CreateDepartmentDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const code = input.code.toUpperCase();
      const duplicate = await tx.department.findUnique({ where: { tenantId_code: { tenantId: user.tenantId, code } } });
      if (duplicate) throw conflict("DEPARTMENT_CODE_TAKEN", "A department with this code already exists");
      if (input.parentId) {
        const parent = await tx.department.findUnique({ where: { id: input.parentId } });
        if (!parent || parent.tenantId !== user.tenantId) throw badRequest("INVALID_PARENT", "Parent department not found");
      }
      if (input.managerEmployeeId) {
        const manager = await tx.employee.findUnique({ where: { id: input.managerEmployeeId } });
        if (!manager || manager.tenantId !== user.tenantId) throw badRequest("INVALID_MANAGER", "Manager employee not found");
      }
      const department = await tx.department.create({ data: { ...input, code, tenantId: user.tenantId } });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "department.created",
        entityType: "Department",
        entityId: department.id,
        after: { name: department.name, code: department.code, parentId: department.parentId },
      });
      return department;
    });
  }

  async updateDepartment(user: AuthUser, id: string, input: UpdateDepartmentDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const existing = await tx.department.findUnique({ where: { id } });
      if (!existing || existing.tenantId !== user.tenantId) throw notFound("DEPARTMENT_NOT_FOUND", "Department not found");
      if (input.code) {
        const code = input.code.toUpperCase();
        const duplicate = await tx.department.findUnique({ where: { tenantId_code: { tenantId: user.tenantId, code } } });
        if (duplicate && duplicate.id !== id) throw conflict("DEPARTMENT_CODE_TAKEN", "A department with this code already exists");
      }
      if (input.parentId !== undefined && input.parentId !== null) {
        if (input.parentId === id) throw badRequest("INVALID_PARENT", "A department cannot be its own parent");
        const parent = await tx.department.findUnique({ where: { id: input.parentId } });
        if (!parent || parent.tenantId !== user.tenantId) throw badRequest("INVALID_PARENT", "Parent department not found");
        let cursor: string | null = parent.parentId;
        const seen = new Set<string>([parent.id]);
        while (cursor) {
          if (cursor === id) throw badRequest("DEPARTMENT_CYCLE", "Department hierarchy cannot contain cycles");
          if (seen.has(cursor)) break;
          seen.add(cursor);
          const next = await tx.department.findUnique({ where: { id: cursor }, select: { parentId: true } });
          cursor = next?.parentId ?? null;
        }
      }
      if (input.managerEmployeeId) {
        const manager = await tx.employee.findUnique({ where: { id: input.managerEmployeeId } });
        if (!manager || manager.tenantId !== user.tenantId) throw badRequest("INVALID_MANAGER", "Manager employee not found");
      }
      const updated = await tx.department.update({
        where: { id },
        data: { ...input, ...(input.code ? { code: input.code.toUpperCase() } : {}) },
      });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "department.updated",
        entityType: "Department",
        entityId: id,
        before: { name: existing.name, code: existing.code, parentId: existing.parentId },
        after: { name: updated.name, code: updated.code, parentId: updated.parentId },
      });
      return updated;
    });
  }

  async deleteDepartment(user: AuthUser, id: string) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const existing = await tx.department.findUnique({ where: { id } });
      if (!existing || existing.tenantId !== user.tenantId) throw notFound("DEPARTMENT_NOT_FOUND", "Department not found");
      const [employees, children, positions] = await Promise.all([
        tx.employee.count({ where: { departmentId: id, deletedAt: null } }),
        tx.department.count({ where: { parentId: id } }),
        tx.position.count({ where: { departmentId: id } }),
      ]);
      if (employees > 0) throw conflict("DEPARTMENT_IN_USE", "Department is assigned to employees");
      if (children > 0) throw conflict("DEPARTMENT_HAS_CHILDREN", "Department has child departments");
      if (positions > 0) throw conflict("DEPARTMENT_HAS_POSITIONS", "Department has positions");
      await tx.department.delete({ where: { id } });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "department.deleted",
        entityType: "Department",
        entityId: id,
        before: { name: existing.name, code: existing.code },
      });
      return { deleted: true };
    });
  }

  async listPositions(user: AuthUser, query: OrganizationListQueryDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const { skip, take, page, pageSize } = pageArgs(query);
      const where: Prisma.PositionWhereInput = {
        tenantId: user.tenantId,
        ...(query.departmentId ? { departmentId: query.departmentId } : {}),
        ...(query.search
          ? {
              OR: [
                { title: { contains: query.search, mode: "insensitive" } },
                { code: { contains: query.search, mode: "insensitive" } },
              ],
            }
          : {}),
      };
      const [rows, total] = await Promise.all([
        tx.position.findMany({ where, orderBy: { title: "asc" }, skip, take }),
        tx.position.count({ where }),
      ]);
      return paginated(rows, total, page, pageSize);
    });
  }

  async createPosition(user: AuthUser, input: CreatePositionDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const code = input.code.toUpperCase();
      const duplicate = await tx.position.findUnique({ where: { tenantId_code: { tenantId: user.tenantId, code } } });
      if (duplicate) throw conflict("POSITION_CODE_TAKEN", "A position with this code already exists");
      if (input.departmentId) {
        const department = await tx.department.findUnique({ where: { id: input.departmentId } });
        if (!department || department.tenantId !== user.tenantId) throw badRequest("INVALID_DEPARTMENT", "Department not found");
      }
      const position = await tx.position.create({ data: { ...input, code, tenantId: user.tenantId } });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "position.created",
        entityType: "Position",
        entityId: position.id,
        after: { title: position.title, code: position.code, departmentId: position.departmentId },
      });
      return position;
    });
  }

  async updatePosition(user: AuthUser, id: string, input: UpdatePositionDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const existing = await tx.position.findUnique({ where: { id } });
      if (!existing || existing.tenantId !== user.tenantId) throw notFound("POSITION_NOT_FOUND", "Position not found");
      if (input.code) {
        const code = input.code.toUpperCase();
        const duplicate = await tx.position.findUnique({ where: { tenantId_code: { tenantId: user.tenantId, code } } });
        if (duplicate && duplicate.id !== id) throw conflict("POSITION_CODE_TAKEN", "A position with this code already exists");
      }
      if (input.departmentId) {
        const department = await tx.department.findUnique({ where: { id: input.departmentId } });
        if (!department || department.tenantId !== user.tenantId) throw badRequest("INVALID_DEPARTMENT", "Department not found");
      }
      const updated = await tx.position.update({
        where: { id },
        data: { ...input, ...(input.code ? { code: input.code.toUpperCase() } : {}) },
      });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "position.updated",
        entityType: "Position",
        entityId: id,
        before: { title: existing.title, code: existing.code, departmentId: existing.departmentId },
        after: { title: updated.title, code: updated.code, departmentId: updated.departmentId },
      });
      return updated;
    });
  }

  async deletePosition(user: AuthUser, id: string) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const existing = await tx.position.findUnique({ where: { id } });
      if (!existing || existing.tenantId !== user.tenantId) throw notFound("POSITION_NOT_FOUND", "Position not found");
      const employees = await tx.employee.count({ where: { positionId: id, deletedAt: null } });
      if (employees > 0) throw conflict("POSITION_IN_USE", "Position is assigned to employees");
      await tx.position.delete({ where: { id } });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "position.deleted",
        entityType: "Position",
        entityId: id,
        before: { title: existing.title, code: existing.code },
      });
      return { deleted: true };
    });
  }

  async listSchedules(user: AuthUser) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const schedules = await tx.workSchedule.findMany({
        where: { tenantId: user.tenantId },
        orderBy: [{ isDefault: "desc" }, { name: "asc" }],
      });
      const days = await tx.workScheduleDay.findMany({
        where: { tenantId: user.tenantId, scheduleId: { in: schedules.map((schedule) => schedule.id) } },
        orderBy: { dayOfWeek: "asc" },
      });
      return schedules.map((schedule) => ({
        ...schedule,
        days: days.filter((day) => day.scheduleId === schedule.id),
      }));
    });
  }

  async createSchedule(user: AuthUser, input: CreateScheduleDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const code = input.code.toUpperCase();
      const duplicate = await tx.workSchedule.findUnique({ where: { tenantId_code: { tenantId: user.tenantId, code } } });
      if (duplicate) throw conflict("SCHEDULE_CODE_TAKEN", "A schedule with this code already exists");
      const uniqueDays = new Set(input.days.map((day) => day.dayOfWeek));
      if (uniqueDays.size !== input.days.length) throw badRequest("DUPLICATE_DAY", "Each day of week may appear only once");
      if (input.isDefault) {
        await tx.workSchedule.updateMany({ where: { tenantId: user.tenantId, isDefault: true }, data: { isDefault: false } });
      }
      const schedule = await tx.workSchedule.create({
        data: {
          tenantId: user.tenantId,
          name: input.name,
          code,
          timezone: input.timezone,
          weeklyHours: input.weeklyHours,
          isDefault: input.isDefault,
        },
      });
      await tx.workScheduleDay.createMany({
        data: input.days.map((day) => ({
          tenantId: user.tenantId,
          scheduleId: schedule.id,
          dayOfWeek: day.dayOfWeek,
          isWorkingDay: day.isWorkingDay,
          startTime: day.startTime,
          endTime: day.endTime,
          breakMinutes: day.breakMinutes,
        })),
      });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "schedule.created",
        entityType: "WorkSchedule",
        entityId: schedule.id,
        after: { name: schedule.name, code: schedule.code, isDefault: schedule.isDefault },
      });
      const days = await tx.workScheduleDay.findMany({ where: { scheduleId: schedule.id }, orderBy: { dayOfWeek: "asc" } });
      return { ...schedule, days };
    });
  }

  async updateSchedule(user: AuthUser, id: string, input: UpdateScheduleDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const existing = await tx.workSchedule.findUnique({ where: { id } });
      if (!existing || existing.tenantId !== user.tenantId) throw notFound("SCHEDULE_NOT_FOUND", "Schedule not found");
      if (input.code) {
        const code = input.code.toUpperCase();
        const duplicate = await tx.workSchedule.findUnique({ where: { tenantId_code: { tenantId: user.tenantId, code } } });
        if (duplicate && duplicate.id !== id) throw conflict("SCHEDULE_CODE_TAKEN", "A schedule with this code already exists");
      }
      if (input.days) {
        const uniqueDays = new Set(input.days.map((day) => day.dayOfWeek));
        if (uniqueDays.size !== input.days.length) throw badRequest("DUPLICATE_DAY", "Each day of week may appear only once");
      }
      if (input.isDefault === true) {
        await tx.workSchedule.updateMany({
          where: { tenantId: user.tenantId, isDefault: true, id: { not: id } },
          data: { isDefault: false },
        });
      }
      const { days, ...scheduleData } = input;
      const updated = await tx.workSchedule.update({
        where: { id },
        data: { ...scheduleData, ...(input.code ? { code: input.code.toUpperCase() } : {}) },
      });
      if (days) {
        await tx.workScheduleDay.deleteMany({ where: { scheduleId: id } });
        await tx.workScheduleDay.createMany({
          data: days.map((day) => ({
            tenantId: user.tenantId,
            scheduleId: id,
            dayOfWeek: day.dayOfWeek,
            isWorkingDay: day.isWorkingDay,
            startTime: day.startTime,
            endTime: day.endTime,
            breakMinutes: day.breakMinutes,
          })),
        });
      }
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "schedule.updated",
        entityType: "WorkSchedule",
        entityId: id,
        before: { name: existing.name, code: existing.code, isDefault: existing.isDefault },
        after: { name: updated.name, code: updated.code, isDefault: updated.isDefault },
      });
      const scheduleDays = await tx.workScheduleDay.findMany({ where: { scheduleId: id }, orderBy: { dayOfWeek: "asc" } });
      return { ...updated, days: scheduleDays };
    });
  }

  async deleteSchedule(user: AuthUser, id: string) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const existing = await tx.workSchedule.findUnique({ where: { id } });
      if (!existing || existing.tenantId !== user.tenantId) throw notFound("SCHEDULE_NOT_FOUND", "Schedule not found");
      if (existing.isDefault) throw conflict("DEFAULT_SCHEDULE", "The default schedule cannot be deleted");
      const employees = await tx.employee.count({ where: { workScheduleId: id, deletedAt: null } });
      if (employees > 0) throw conflict("SCHEDULE_IN_USE", "Schedule is assigned to employees");
      await tx.workScheduleDay.deleteMany({ where: { scheduleId: id } });
      await tx.workSchedule.delete({ where: { id } });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "schedule.deleted",
        entityType: "WorkSchedule",
        entityId: id,
        before: { name: existing.name, code: existing.code },
      });
      return { deleted: true };
    });
  }

  async listHolidays(user: AuthUser, query: OrganizationListQueryDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const { skip, take, page, pageSize } = pageArgs(query);
      const where: Prisma.HolidayWhereInput = {
        tenantId: user.tenantId,
        ...(query.locationId ? { locationId: query.locationId } : {}),
        ...(query.search ? { name: { contains: query.search, mode: "insensitive" } } : {}),
      };
      const [rows, total] = await Promise.all([
        tx.holiday.findMany({ where, orderBy: { date: "asc" }, skip, take }),
        tx.holiday.count({ where }),
      ]);
      return paginated(rows, total, page, pageSize);
    });
  }

  async createHoliday(user: AuthUser, input: CreateHolidayDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      if (input.locationId) {
        const location = await tx.location.findUnique({ where: { id: input.locationId } });
        if (!location || location.tenantId !== user.tenantId) throw badRequest("INVALID_LOCATION", "Location not found");
      }
      const holiday = await tx.holiday.create({
        data: { ...input, date: parseDateOnly(input.date), tenantId: user.tenantId },
      });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "holiday.created",
        entityType: "Holiday",
        entityId: holiday.id,
        after: { name: holiday.name, date: input.date, recurring: holiday.recurring },
      });
      return holiday;
    });
  }

  async updateHoliday(user: AuthUser, id: string, input: UpdateHolidayDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const existing = await tx.holiday.findUnique({ where: { id } });
      if (!existing || existing.tenantId !== user.tenantId) throw notFound("HOLIDAY_NOT_FOUND", "Holiday not found");
      if (input.locationId) {
        const location = await tx.location.findUnique({ where: { id: input.locationId } });
        if (!location || location.tenantId !== user.tenantId) throw badRequest("INVALID_LOCATION", "Location not found");
      }
      const { date, ...rest } = input;
      const updated = await tx.holiday.update({
        where: { id },
        data: { ...rest, ...(date ? { date: parseDateOnly(date) } : {}) },
      });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "holiday.updated",
        entityType: "Holiday",
        entityId: id,
        before: { name: existing.name, date: existing.date.toISOString().slice(0, 10), recurring: existing.recurring },
        after: { name: updated.name, date: updated.date.toISOString().slice(0, 10), recurring: updated.recurring },
      });
      return updated;
    });
  }

  async deleteHoliday(user: AuthUser, id: string) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const existing = await tx.holiday.findUnique({ where: { id } });
      if (!existing || existing.tenantId !== user.tenantId) throw notFound("HOLIDAY_NOT_FOUND", "Holiday not found");
      await tx.holiday.delete({ where: { id } });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "holiday.deleted",
        entityType: "Holiday",
        entityId: id,
        before: { name: existing.name, date: existing.date.toISOString().slice(0, 10) },
      });
      return { deleted: true };
    });
  }
}
