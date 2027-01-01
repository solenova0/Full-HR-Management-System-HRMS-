import { Injectable } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { AccessService } from "../../common/access.service";
import { AuditService } from "../../common/audit.service";
import { CryptoService } from "../../common/crypto.service";
import type { AuthUser } from "../../common/decorators";
import type {
  BankAccountDto,
  ChangeEmploymentDto,
  CreateEmployeeDto,
  EmergencyContactDto,
  EmployeeListQueryDto,
  TerminateEmployeeDto,
  UpdateEmployeeDto,
} from "../../common/dto";
import { badRequest, conflict, notFound } from "../../common/errors";
import { NumberSequenceService } from "../../common/number-sequence.service";
import { pageArgs, paginated } from "../../common/pagination";
import { PrismaService } from "../../common/prisma/prisma.service";
import { TenantPrismaService } from "../../common/prisma/tenant-prisma.service";
import { formatDateOnly, parseDateOnly } from "../../common/utils";
import { OnboardingService } from "../onboarding/onboarding.service";
import { PlanLimitsService } from "../subscriptions/plan-limits.service";

@Injectable()
export class EmployeesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenantPrisma: TenantPrismaService,
    private readonly sequences: NumberSequenceService,
    private readonly audit: AuditService,
    private readonly crypto: CryptoService,
    private readonly access: AccessService,
    private readonly planLimits: PlanLimitsService,
    private readonly onboarding: OnboardingService,
  ) {}

  private async validateReferences(
    tx: Prisma.TransactionClient,
    tenantId: string,
    input: {
      departmentId?: string | null;
      positionId?: string | null;
      locationId?: string | null;
      managerEmployeeId?: string | null;
      workScheduleId?: string | null;
    },
    selfId?: string,
  ): Promise<void> {
    if (input.departmentId) {
      const row = await tx.department.findUnique({ where: { id: input.departmentId } });
      if (!row || row.tenantId !== tenantId) throw badRequest("INVALID_DEPARTMENT", "Department not found");
    }
    if (input.positionId) {
      const row = await tx.position.findUnique({ where: { id: input.positionId } });
      if (!row || row.tenantId !== tenantId) throw badRequest("INVALID_POSITION", "Position not found");
    }
    if (input.locationId) {
      const row = await tx.location.findUnique({ where: { id: input.locationId } });
      if (!row || row.tenantId !== tenantId) throw badRequest("INVALID_LOCATION", "Location not found");
    }
    if (input.workScheduleId) {
      const row = await tx.workSchedule.findUnique({ where: { id: input.workScheduleId } });
      if (!row || row.tenantId !== tenantId) throw badRequest("INVALID_SCHEDULE", "Work schedule not found");
    }
    if (input.managerEmployeeId) {
      if (selfId && input.managerEmployeeId === selfId) throw badRequest("INVALID_MANAGER", "An employee cannot be their own manager");
      const manager = await tx.employee.findUnique({ where: { id: input.managerEmployeeId } });
      if (!manager || manager.tenantId !== tenantId || manager.deletedAt) throw badRequest("INVALID_MANAGER", "Manager employee not found");
      if (selfId) {
        let cursor: string | null = manager.managerEmployeeId;
        const seen = new Set<string>([manager.id]);
        while (cursor) {
          if (cursor === selfId) throw badRequest("MANAGER_CYCLE", "Reporting line cannot contain cycles");
          if (seen.has(cursor)) break;
          seen.add(cursor);
          const next: { managerEmployeeId: string | null } | null = await tx.employee.findUnique({
            where: { id: cursor },
            select: { managerEmployeeId: true },
          });
          cursor = next?.managerEmployeeId ?? null;
        }
      }
    }
  }

  private async summarize(tx: Prisma.TransactionClient, tenantId: string, employees: { id: string; departmentId: string | null; positionId: string | null; locationId: string | null; managerEmployeeId: string | null }[]) {
    const deptIds = [...new Set(employees.map((e) => e.departmentId).filter((id): id is string => Boolean(id)))];
    const posIds = [...new Set(employees.map((e) => e.positionId).filter((id): id is string => Boolean(id)))];
    const locIds = [...new Set(employees.map((e) => e.locationId).filter((id): id is string => Boolean(id)))];
    const mgrIds = [...new Set(employees.map((e) => e.managerEmployeeId).filter((id): id is string => Boolean(id)))];
    const [departments, positions, locations, managers] = await Promise.all([
      deptIds.length ? tx.department.findMany({ where: { tenantId, id: { in: deptIds } }, select: { id: true, name: true } }) : [],
      posIds.length ? tx.position.findMany({ where: { tenantId, id: { in: posIds } }, select: { id: true, title: true } }) : [],
      locIds.length ? tx.location.findMany({ where: { tenantId, id: { in: locIds } }, select: { id: true, name: true } }) : [],
      mgrIds.length
        ? tx.employee.findMany({
            where: { tenantId, id: { in: mgrIds } },
            select: { id: true, firstName: true, lastName: true, employeeNumber: true },
          })
        : [],
    ]);
    const deptMap = new Map(departments.map((d) => [d.id, d]));
    const posMap = new Map(positions.map((p) => [p.id, p]));
    const locMap = new Map(locations.map((l) => [l.id, l]));
    const mgrMap = new Map(managers.map((m) => [m.id, m]));
    return employees.map((employee) => ({
      ...employee,
      department: employee.departmentId ? deptMap.get(employee.departmentId) ?? null : null,
      position: employee.positionId ? posMap.get(employee.positionId) ?? null : null,
      location: employee.locationId ? locMap.get(employee.locationId) ?? null : null,
      manager: employee.managerEmployeeId ? mgrMap.get(employee.managerEmployeeId) ?? null : null,
    }));
  }

  async list(user: AuthUser, query: EmployeeListQueryDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const { skip, take, page, pageSize } = pageArgs(query);
      const visibleIds = await this.access.visibleEmployeeIds(tx, user);
      const where: Prisma.EmployeeWhereInput = {
        tenantId: user.tenantId,
        deletedAt: null,
        ...(visibleIds !== null ? { id: { in: visibleIds } } : {}),
        ...(query.status ? { status: query.status as never } : {}),
        ...(query.departmentId ? { departmentId: query.departmentId } : {}),
        ...(query.positionId ? { positionId: query.positionId } : {}),
        ...(query.locationId ? { locationId: query.locationId } : {}),
        ...(query.managerEmployeeId ? { managerEmployeeId: query.managerEmployeeId } : {}),
        ...(query.employmentType ? { employmentType: query.employmentType as never } : {}),
        ...(query.search
          ? {
              OR: [
                { firstName: { contains: query.search, mode: "insensitive" } },
                { lastName: { contains: query.search, mode: "insensitive" } },
                { email: { contains: query.search, mode: "insensitive" } },
                { employeeNumber: { contains: query.search, mode: "insensitive" } },
              ],
            }
          : {}),
      };
      const sortBy = query.sortBy && ["firstName", "lastName", "employeeNumber", "hireDate", "createdAt", "status"].includes(query.sortBy)
        ? query.sortBy
        : "firstName";
      const [rows, total] = await Promise.all([
        tx.employee.findMany({
          where,
          orderBy: [{ [sortBy]: query.sortOrder }, { id: "asc" }],
          skip,
          take,
        }),
        tx.employee.count({ where }),
      ]);
      const enriched = await this.summarize(tx, user.tenantId, rows);
      return paginated(enriched, total, page, pageSize);
    });
  }

  async getMe(user: AuthUser) {
    if (!user.employeeId) throw notFound("EMPLOYEE_PROFILE_NOT_FOUND", "No employee profile is linked to your account");
    return this.getByIdInternal(user, user.employeeId, true);
  }

  async getById(user: AuthUser, id: string) {
    return this.getByIdInternal(user, id, false);
  }

  private async getByIdInternal(user: AuthUser, id: string, self: boolean) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const employee = await tx.employee.findUnique({ where: { id } });
      if (!employee || employee.tenantId !== user.tenantId || employee.deletedAt) {
        throw notFound("EMPLOYEE_NOT_FOUND", "Employee not found");
      }
      if (!self) await this.access.assertVisible(tx, user, id);
      const [summary] = await this.summarize(tx, user.tenantId, [employee]);
      const [contacts, bankAccounts, history] = await Promise.all([
        tx.emergencyContact.findMany({ where: { employeeId: id }, orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }] }),
        tx.bankAccount.findMany({
          where: { employeeId: id },
          orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }],
          select: {
            id: true,
            bankName: true,
            accountName: true,
            accountNumberLast4: true,
            currency: true,
            isPrimary: true,
            createdAt: true,
          },
        }),
        tx.employmentHistory.findMany({ where: { employeeId: id }, orderBy: [{ effectiveDate: "desc" }, { createdAt: "desc" }] }),
      ]);
      return { ...summary, emergencyContacts: contacts, bankAccounts, employmentHistory: history };
    });
  }

  async create(user: AuthUser, input: CreateEmployeeDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      await this.validateReferences(tx, user.tenantId, input);
      await this.planLimits.assertCanAddEmployee(tx, user.tenantId);
      let employeeNumber = input.employeeNumber?.trim();
      if (employeeNumber) {
        const duplicate = await tx.employee.findUnique({
          where: { tenantId_employeeNumber: { tenantId: user.tenantId, employeeNumber } },
        });
        if (duplicate) throw conflict("EMPLOYEE_NUMBER_TAKEN", "An employee with this number already exists");
      } else {
        employeeNumber = await this.sequences.next(tx, user.tenantId, "employee", "EMP-", 4);
      }
      if (input.email) {
        const duplicateEmail = await tx.employee.findFirst({
          where: { tenantId: user.tenantId, email: { equals: input.email, mode: "insensitive" }, deletedAt: null },
        });
        if (duplicateEmail) throw conflict("EMPLOYEE_EMAIL_TAKEN", "An employee with this email already exists");
      }
      const employee = await tx.employee.create({
        data: {
          tenantId: user.tenantId,
          employeeNumber,
          firstName: input.firstName,
          lastName: input.lastName,
          email: input.email ?? null,
          personalEmail: input.personalEmail ?? null,
          phone: input.phone ?? null,
          dateOfBirth: input.dateOfBirth ? parseDateOnly(input.dateOfBirth) : null,
          gender: input.gender ?? null,
          nationalId: input.nationalId ?? null,
          addressLine1: input.addressLine1 ?? null,
          addressLine2: input.addressLine2 ?? null,
          city: input.city ?? null,
          state: input.state ?? null,
          postalCode: input.postalCode ?? null,
          country: input.country ?? null,
          departmentId: input.departmentId ?? null,
          positionId: input.positionId ?? null,
          locationId: input.locationId ?? null,
          managerEmployeeId: input.managerEmployeeId ?? null,
          workScheduleId: input.workScheduleId ?? null,
          employmentType: input.employmentType,
          hireDate: parseDateOnly(input.hireDate),
          probationEndDate: input.probationEndDate ? parseDateOnly(input.probationEndDate) : null,
          status: input.status,
        },
      });
      await tx.employmentHistory.create({
        data: {
          tenantId: user.tenantId,
          employeeId: employee.id,
          changeType: "HIRE",
          effectiveDate: employee.hireDate,
          after: {
            employeeNumber,
            departmentId: employee.departmentId,
            positionId: employee.positionId,
            locationId: employee.locationId,
            managerEmployeeId: employee.managerEmployeeId,
            status: employee.status,
            jobTitle: null,
          },
          note: "Employee created",
          createdByUserId: user.userId,
        },
      });
      const onboarding = await this.onboarding.autoCreateInstance(tx, user.tenantId, employee, "employee.create");
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "employee.created",
        entityType: "Employee",
        entityId: employee.id,
        after: {
          employeeNumber,
          firstName: employee.firstName,
          lastName: employee.lastName,
          email: employee.email,
          status: employee.status,
          onboardingId: onboarding?.id ?? null,
        },
      });
      const [enriched] = await this.summarize(tx, user.tenantId, [employee]);
      return { ...enriched, onboarding };
    });
  }

  async update(user: AuthUser, id: string, input: UpdateEmployeeDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const existing = await tx.employee.findUnique({ where: { id } });
      if (!existing || existing.tenantId !== user.tenantId || existing.deletedAt) {
        throw notFound("EMPLOYEE_NOT_FOUND", "Employee not found");
      }
      await this.access.assertVisible(tx, user, id);
      await this.validateReferences(tx, user.tenantId, input, id);
      if (input.employeeNumber && input.employeeNumber !== existing.employeeNumber) {
        const duplicate = await tx.employee.findUnique({
          where: { tenantId_employeeNumber: { tenantId: user.tenantId, employeeNumber: input.employeeNumber } },
        });
        if (duplicate && duplicate.id !== id) throw conflict("EMPLOYEE_NUMBER_TAKEN", "An employee with this number already exists");
      }
      if (input.email && input.email !== existing.email) {
        const duplicateEmail = await tx.employee.findFirst({
          where: { tenantId: user.tenantId, email: { equals: input.email, mode: "insensitive" }, deletedAt: null, id: { not: id } },
        });
        if (duplicateEmail) throw conflict("EMPLOYEE_EMAIL_TAKEN", "An employee with this email already exists");
      }
      const data: Prisma.EmployeeUpdateInput = {
        ...(input.employeeNumber !== undefined ? { employeeNumber: input.employeeNumber } : {}),
        ...(input.firstName !== undefined ? { firstName: input.firstName } : {}),
        ...(input.lastName !== undefined ? { lastName: input.lastName } : {}),
        ...(input.email !== undefined ? { email: input.email } : {}),
        ...(input.personalEmail !== undefined ? { personalEmail: input.personalEmail } : {}),
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
        ...(input.dateOfBirth !== undefined ? { dateOfBirth: input.dateOfBirth ? parseDateOnly(input.dateOfBirth) : null } : {}),
        ...(input.gender !== undefined ? { gender: input.gender } : {}),
        ...(input.nationalId !== undefined ? { nationalId: input.nationalId } : {}),
        ...(input.addressLine1 !== undefined ? { addressLine1: input.addressLine1 } : {}),
        ...(input.addressLine2 !== undefined ? { addressLine2: input.addressLine2 } : {}),
        ...(input.city !== undefined ? { city: input.city } : {}),
        ...(input.state !== undefined ? { state: input.state } : {}),
        ...(input.postalCode !== undefined ? { postalCode: input.postalCode } : {}),
        ...(input.country !== undefined ? { country: input.country } : {}),
        ...(input.departmentId !== undefined ? { departmentId: input.departmentId } : {}),
        ...(input.positionId !== undefined ? { positionId: input.positionId } : {}),
        ...(input.locationId !== undefined ? { locationId: input.locationId } : {}),
        ...(input.managerEmployeeId !== undefined ? { managerEmployeeId: input.managerEmployeeId } : {}),
        ...(input.workScheduleId !== undefined ? { workScheduleId: input.workScheduleId } : {}),
        ...(input.employmentType !== undefined ? { employmentType: input.employmentType } : {}),
        ...(input.hireDate !== undefined ? { hireDate: parseDateOnly(input.hireDate) } : {}),
        ...(input.probationEndDate !== undefined
          ? { probationEndDate: input.probationEndDate ? parseDateOnly(input.probationEndDate) : null }
          : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
      };
      if (input.status === "TERMINATED" && existing.status !== "TERMINATED" && !existing.terminationDate) {
        data.terminationDate = new Date();
        data.terminationType = "OTHER";
        data.terminationReason = "Updated via employee record";
      }
      const updated = await tx.employee.update({ where: { id }, data });
      const structuralChanges: string[] = [];
      if (input.departmentId !== undefined && input.departmentId !== existing.departmentId) structuralChanges.push("department");
      if (input.locationId !== undefined && input.locationId !== existing.locationId) structuralChanges.push("location");
      if (input.positionId !== undefined && input.positionId !== existing.positionId) structuralChanges.push("position");
      if (input.managerEmployeeId !== undefined && input.managerEmployeeId !== existing.managerEmployeeId) structuralChanges.push("manager");
      if (input.employmentType !== undefined && input.employmentType !== existing.employmentType) structuralChanges.push("employmentType");
      if (input.status !== undefined && input.status !== existing.status) structuralChanges.push("status");
      if (structuralChanges.length > 0) {
        const changeType = (input.status !== undefined && input.status !== existing.status)
          ? "STATUS_CHANGE"
          : input.positionId !== undefined && input.positionId !== existing.positionId
            ? "POSITION_CHANGE"
            : input.managerEmployeeId !== undefined && input.managerEmployeeId !== existing.managerEmployeeId
              ? "MANAGER_CHANGE"
              : "TRANSFER";
        await tx.employmentHistory.create({
          data: {
            tenantId: user.tenantId,
            employeeId: id,
            changeType,
            effectiveDate: new Date(),
            before: {
              departmentId: existing.departmentId,
              positionId: existing.positionId,
              locationId: existing.locationId,
              managerEmployeeId: existing.managerEmployeeId,
              employmentType: existing.employmentType,
              status: existing.status,
            },
            after: {
              departmentId: updated.departmentId,
              positionId: updated.positionId,
              locationId: updated.locationId,
              managerEmployeeId: updated.managerEmployeeId,
              employmentType: updated.employmentType,
              status: updated.status,
            },
            note: `Changed: ${structuralChanges.join(", ")}`,
            createdByUserId: user.userId,
          },
        });
      }
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "employee.updated",
        entityType: "Employee",
        entityId: id,
        before: {
          firstName: existing.firstName,
          lastName: existing.lastName,
          email: existing.email,
          status: existing.status,
          departmentId: existing.departmentId,
          positionId: existing.positionId,
          locationId: existing.locationId,
          managerEmployeeId: existing.managerEmployeeId,
        },
        after: {
          firstName: updated.firstName,
          lastName: updated.lastName,
          email: updated.email,
          status: updated.status,
          departmentId: updated.departmentId,
          positionId: updated.positionId,
          locationId: updated.locationId,
          managerEmployeeId: updated.managerEmployeeId,
        },
      });
      const [enriched] = await this.summarize(tx, user.tenantId, [updated]);
      return enriched;
    });
  }

  async archive(user: AuthUser, id: string) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const existing = await tx.employee.findUnique({ where: { id } });
      if (!existing || existing.tenantId !== user.tenantId || existing.deletedAt) {
        throw notFound("EMPLOYEE_NOT_FOUND", "Employee not found");
      }
      const now = new Date();
      await tx.employee.update({
        where: { id },
        data: {
          deletedAt: now,
          status: "TERMINATED",
          terminationDate: existing.terminationDate ?? now,
          terminationType: existing.terminationType ?? "OTHER",
          terminationReason: existing.terminationReason ?? "Archived",
        },
      });
      await tx.employmentHistory.create({
        data: {
          tenantId: user.tenantId,
          employeeId: id,
          changeType: "TERMINATION",
          effectiveDate: parseDateOnly(formatDateOnly(now)),
          before: { status: existing.status, deletedAt: null },
          after: { status: "TERMINATED", deletedAt: now.toISOString() },
          note: "Employee archived",
          createdByUserId: user.userId,
        },
      });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "employee.archived",
        entityType: "Employee",
        entityId: id,
        before: { status: existing.status, employeeNumber: existing.employeeNumber },
        after: { status: "TERMINATED", deletedAt: now.toISOString() },
      });
      return { archived: true };
    });
  }

  async terminate(user: AuthUser, id: string, input: TerminateEmployeeDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const existing = await tx.employee.findUnique({ where: { id } });
      if (!existing || existing.tenantId !== user.tenantId || existing.deletedAt) {
        throw notFound("EMPLOYEE_NOT_FOUND", "Employee not found");
      }
      if (existing.status === "TERMINATED") throw conflict("ALREADY_TERMINATED", "Employee is already terminated");
      const terminationDate = parseDateOnly(input.terminationDate);
      if (terminationDate.getTime() < existing.hireDate.getTime()) {
        throw badRequest("INVALID_TERMINATION_DATE", "Termination date cannot be before hire date");
      }
      const updated = await tx.employee.update({
        where: { id },
        data: {
          status: "TERMINATED",
          terminationDate,
          terminationType: input.terminationType,
          terminationReason: input.reason,
        },
      });
      await tx.employmentHistory.create({
        data: {
          tenantId: user.tenantId,
          employeeId: id,
          changeType: "TERMINATION",
          effectiveDate: terminationDate,
          before: { status: existing.status },
          after: { status: "TERMINATED", terminationType: input.terminationType, terminationDate: input.terminationDate },
          note: input.reason,
          createdByUserId: user.userId,
        },
      });
      if (updated.userId) {
        const membership = await tx.membership.findUnique({
          where: { tenantId_userId: { tenantId: user.tenantId, userId: updated.userId } },
        });
        if (membership && membership.status === "ACTIVE") {
          await tx.membership.update({ where: { id: membership.id }, data: { status: "SUSPENDED" } });
          const sessions = await tx.session.findMany({ where: { membershipId: membership.id, revokedAt: null }, select: { id: true } });
          if (sessions.length > 0) {
            const sessionIds = sessions.map((session) => session.id);
            await tx.session.updateMany({ where: { id: { in: sessionIds } }, data: { revokedAt: new Date() } });
            await tx.refreshToken.updateMany({ where: { sessionId: { in: sessionIds }, revokedAt: null }, data: { revokedAt: new Date() } });
          }
        }
      }
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "employee.terminated",
        entityType: "Employee",
        entityId: id,
        before: { status: existing.status },
        after: {
          status: "TERMINATED",
          terminationDate: input.terminationDate,
          terminationType: input.terminationType,
          reason: input.reason,
        },
      });
      const [enriched] = await this.summarize(tx, user.tenantId, [updated]);
      return enriched;
    });
  }

  async changeEmployment(user: AuthUser, id: string, input: ChangeEmploymentDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const existing = await tx.employee.findUnique({ where: { id } });
      if (!existing || existing.tenantId !== user.tenantId || existing.deletedAt) {
        throw notFound("EMPLOYEE_NOT_FOUND", "Employee not found");
      }
      await this.validateReferences(tx, user.tenantId, input, id);
      const updated = await tx.employee.update({
        where: { id },
        data: {
          ...(input.departmentId !== undefined ? { departmentId: input.departmentId } : {}),
          ...(input.positionId !== undefined ? { positionId: input.positionId } : {}),
          ...(input.locationId !== undefined ? { locationId: input.locationId } : {}),
          ...(input.managerEmployeeId !== undefined ? { managerEmployeeId: input.managerEmployeeId } : {}),
        },
      });
      const history = await tx.employmentHistory.create({
        data: {
          tenantId: user.tenantId,
          employeeId: id,
          changeType: input.changeType,
          effectiveDate: parseDateOnly(input.effectiveDate),
          before: {
            departmentId: existing.departmentId,
            positionId: existing.positionId,
            locationId: existing.locationId,
            managerEmployeeId: existing.managerEmployeeId,
          },
          after: {
            departmentId: updated.departmentId,
            positionId: updated.positionId,
            locationId: updated.locationId,
            managerEmployeeId: updated.managerEmployeeId,
          },
          note: input.note,
          createdByUserId: user.userId,
        },
      });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "employee.employment_changed",
        entityType: "Employee",
        entityId: id,
        after: { changeType: input.changeType, effectiveDate: input.effectiveDate, historyId: history.id },
      });
      const [enriched] = await this.summarize(tx, user.tenantId, [updated]);
      return { employee: enriched, history };
    });
  }

  async addEmergencyContact(user: AuthUser, employeeId: string, input: EmergencyContactDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const employee = await tx.employee.findUnique({ where: { id: employeeId } });
      if (!employee || employee.tenantId !== user.tenantId || employee.deletedAt) {
        throw notFound("EMPLOYEE_NOT_FOUND", "Employee not found");
      }
      await this.access.assertVisible(tx, user, employeeId);
      if (input.isPrimary) {
        await tx.emergencyContact.updateMany({ where: { employeeId }, data: { isPrimary: false } });
      }
      const contact = await tx.emergencyContact.create({
        data: {
          tenantId: user.tenantId,
          employeeId,
          name: input.name,
          relationship: input.relationship,
          phone: input.phone,
          email: input.email,
          isPrimary: input.isPrimary,
        },
      });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "employee.emergency_contact_added",
        entityType: "EmergencyContact",
        entityId: contact.id,
        after: { employeeId, name: contact.name, relationship: contact.relationship, isPrimary: contact.isPrimary },
      });
      return contact;
    });
  }

  async deleteEmergencyContact(user: AuthUser, employeeId: string, contactId: string) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const contact = await tx.emergencyContact.findUnique({ where: { id: contactId } });
      if (!contact || contact.tenantId !== user.tenantId || contact.employeeId !== employeeId) {
        throw notFound("CONTACT_NOT_FOUND", "Emergency contact not found");
      }
      await this.access.assertVisible(tx, user, employeeId);
      await tx.emergencyContact.delete({ where: { id: contactId } });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "employee.emergency_contact_deleted",
        entityType: "EmergencyContact",
        entityId: contactId,
        before: { employeeId, name: contact.name },
      });
      return { deleted: true };
    });
  }

  async listBankAccounts(user: AuthUser, employeeId: string) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const employee = await tx.employee.findUnique({ where: { id: employeeId } });
      if (!employee || employee.tenantId !== user.tenantId || employee.deletedAt) {
        throw notFound("EMPLOYEE_NOT_FOUND", "Employee not found");
      }
      await this.access.assertVisible(tx, user, employeeId);
      return tx.bankAccount.findMany({
        where: { tenantId: user.tenantId, employeeId },
        orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }],
        select: { id: true, bankName: true, accountName: true, accountNumberLast4: true, currency: true, isPrimary: true, createdAt: true },
      });
    });
  }

  async addBankAccount(user: AuthUser, employeeId: string, input: BankAccountDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const employee = await tx.employee.findUnique({ where: { id: employeeId } });
      if (!employee || employee.tenantId !== user.tenantId || employee.deletedAt) {
        throw notFound("EMPLOYEE_NOT_FOUND", "Employee not found");
      }
      await this.access.assertVisible(tx, user, employeeId);
      if (input.isPrimary) {
        await tx.bankAccount.updateMany({ where: { employeeId }, data: { isPrimary: false } });
      }
      const account = await tx.bankAccount.create({
        data: {
          tenantId: user.tenantId,
          employeeId,
          bankName: input.bankName,
          accountName: input.accountName,
          accountNumberEncrypted: this.crypto.encrypt(input.accountNumber),
          accountNumberLast4: this.crypto.last4(input.accountNumber),
          routingNumberEncrypted: input.routingNumber ? this.crypto.encrypt(input.routingNumber) : null,
          ibanEncrypted: input.iban ? this.crypto.encrypt(input.iban) : null,
          currency: input.currency.toUpperCase(),
          isPrimary: input.isPrimary,
        },
        select: { id: true, bankName: true, accountName: true, accountNumberLast4: true, currency: true, isPrimary: true, createdAt: true },
      });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "employee.bank_account_added",
        entityType: "BankAccount",
        entityId: account.id,
        after: { employeeId, bankName: account.bankName, accountNumberLast4: account.accountNumberLast4, isPrimary: account.isPrimary },
      });
      return account;
    });
  }

  async deleteBankAccount(user: AuthUser, employeeId: string, accountId: string) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const account = await tx.bankAccount.findUnique({ where: { id: accountId } });
      if (!account || account.tenantId !== user.tenantId || account.employeeId !== employeeId) {
        throw notFound("BANK_ACCOUNT_NOT_FOUND", "Bank account not found");
      }
      await this.access.assertVisible(tx, user, employeeId);
      await tx.bankAccount.delete({ where: { id: accountId } });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "employee.bank_account_deleted",
        entityType: "BankAccount",
        entityId: accountId,
        before: { employeeId, bankName: account.bankName, accountNumberLast4: account.accountNumberLast4 },
      });
      return { deleted: true };
    });
  }
}
