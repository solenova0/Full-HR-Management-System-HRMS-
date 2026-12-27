import { Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { AuditService } from "../../common/audit.service";
import type { AuthUser } from "../../common/decorators";
import type {
  CreateApplicationDto,
  CreateCandidateDto,
  CreateInterviewDto,
  CreateOfferDto,
  CreateRequisitionDto,
  HireOfferDto,
  InterviewFeedbackDto,
  OfferDecisionDto,
  TalentListQueryDto,
  UpdateApplicationStageDto,
  UpdateCandidateDto,
  UpdateRequisitionDto,
} from "../../common/dto";
import { badRequest, conflict, notFound } from "../../common/errors";
import { NumberSequenceService } from "../../common/number-sequence.service";
import { OutboxService } from "../../common/outbox.service";
import { pageArgs, paginated } from "../../common/pagination";
import { TenantPrismaService } from "../../common/prisma/tenant-prisma.service";
import { addDays, parseDateOnly } from "../../common/utils";
import { PlanLimitsService } from "../subscriptions/plan-limits.service";

const CLOSED_APPLICATION_STAGES = new Set(["HIRED", "REJECTED", "WITHDRAWN"]);
const OFFER_ACTIVE_STATUSES = ["DRAFT", "SENT", "ACCEPTED"] as const;

function dec(value: Prisma.Decimal | string | number | null | undefined): Prisma.Decimal {
  if (value === null || value === undefined) return new Prisma.Decimal(0);
  return new Prisma.Decimal(value);
}

function moneyString(value: Prisma.Decimal | string | number | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  return dec(value).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP).toFixed(2);
}

function salaryString(value: Prisma.Decimal | string | number | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  return dec(value).toDecimalPlaces(4, Prisma.Decimal.ROUND_HALF_UP).toFixed(4);
}

function todayUtc(): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

@Injectable()
export class RecruitmentService {
  constructor(
    private readonly tenantPrisma: TenantPrismaService,
    private readonly audit: AuditService,
    private readonly sequences: NumberSequenceService,
    private readonly outbox: OutboxService,
    private readonly planLimits: PlanLimitsService,
  ) {}

  private async validateRequisitionRefs(
    tx: Prisma.TransactionClient,
    tenantId: string,
    input: {
      departmentId?: string | null;
      positionId?: string | null;
      locationId?: string | null;
      hiringManagerEmployeeId?: string | null;
    },
  ): Promise<void> {
    if (input.departmentId) {
      const department = await tx.department.findUnique({ where: { id: input.departmentId } });
      if (!department || department.tenantId !== tenantId) throw badRequest("INVALID_DEPARTMENT", "Department not found");
    }
    if (input.positionId) {
      const position = await tx.position.findUnique({ where: { id: input.positionId } });
      if (!position || position.tenantId !== tenantId) throw badRequest("INVALID_POSITION", "Position not found");
    }
    if (input.locationId) {
      const location = await tx.location.findUnique({ where: { id: input.locationId } });
      if (!location || location.tenantId !== tenantId) throw badRequest("INVALID_LOCATION", "Location not found");
    }
    if (input.hiringManagerEmployeeId) {
      const manager = await tx.employee.findUnique({ where: { id: input.hiringManagerEmployeeId } });
      if (!manager || manager.tenantId !== tenantId || manager.deletedAt) {
        throw badRequest("INVALID_HIRING_MANAGER", "Hiring manager not found");
      }
    }
  }

  private async enrichRequisitions(tx: Prisma.TransactionClient, tenantId: string, rows: Awaited<ReturnType<typeof tx.jobRequisition.findMany>>) {
    const departmentIds = [...new Set(rows.map((row) => row.departmentId).filter((value): value is string => Boolean(value)))];
    const positionIds = [...new Set(rows.map((row) => row.positionId).filter((value): value is string => Boolean(value)))];
    const locationIds = [...new Set(rows.map((row) => row.locationId).filter((value): value is string => Boolean(value)))];
    const managerIds = [...new Set(rows.map((row) => row.hiringManagerEmployeeId).filter((value): value is string => Boolean(value)))];
    const requisitionIds = rows.map((row) => row.id);
    const [departments, positions, locations, managers, applications] = await Promise.all([
      departmentIds.length ? tx.department.findMany({ where: { tenantId, id: { in: departmentIds } } }) : [],
      positionIds.length ? tx.position.findMany({ where: { tenantId, id: { in: positionIds } } }) : [],
      locationIds.length ? tx.location.findMany({ where: { tenantId, id: { in: locationIds } } }) : [],
      managerIds.length
        ? tx.employee.findMany({
            where: { tenantId, id: { in: managerIds } },
            select: { id: true, firstName: true, lastName: true, employeeNumber: true },
          })
        : [],
      requisitionIds.length
        ? tx.application.findMany({
            where: { tenantId, requisitionId: { in: requisitionIds } },
            select: { requisitionId: true, stage: true, status: true },
          })
        : [],
    ]);
    const departmentById = new Map(departments.map((item) => [item.id, item]));
    const positionById = new Map(positions.map((item) => [item.id, item]));
    const locationById = new Map(locations.map((item) => [item.id, item]));
    const managerById = new Map(managers.map((item) => [item.id, item]));
    return rows.map((row) => {
      const apps = applications.filter((app) => app.requisitionId === row.id);
      return {
        ...row,
        salaryMin: moneyString(row.salaryMin),
        salaryMax: moneyString(row.salaryMax),
        department: row.departmentId ? departmentById.get(row.departmentId) ?? null : null,
        position: row.positionId ? positionById.get(row.positionId) ?? null : null,
        location: row.locationId ? locationById.get(row.locationId) ?? null : null,
        hiringManager: row.hiringManagerEmployeeId ? managerById.get(row.hiringManagerEmployeeId) ?? null : null,
        applicationCount: apps.length,
        hiredCount: apps.filter((app) => app.stage === "HIRED").length,
      };
    });
  }

  async listRequisitions(user: AuthUser, query: TalentListQueryDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const { skip, take, page, pageSize } = pageArgs(query);
      const where: Prisma.JobRequisitionWhereInput = {
        tenantId: user.tenantId,
        ...(query.status ? { status: query.status as never } : {}),
        ...(query.search
          ? {
              OR: [
                { title: { contains: query.search, mode: "insensitive" } },
                { description: { contains: query.search, mode: "insensitive" } },
              ],
            }
          : {}),
      };
      const [rows, total] = await Promise.all([
        tx.jobRequisition.findMany({ where, orderBy: { createdAt: "desc" }, skip, take }),
        tx.jobRequisition.count({ where }),
      ]);
      return paginated(await this.enrichRequisitions(tx, user.tenantId, rows), total, page, pageSize);
    });
  }

  async getRequisition(user: AuthUser, id: string) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const requisition = await tx.jobRequisition.findUnique({ where: { id } });
      if (!requisition || requisition.tenantId !== user.tenantId) {
        throw notFound("REQUISITION_NOT_FOUND", "Job requisition not found");
      }
      const [enriched] = await this.enrichRequisitions(tx, user.tenantId, [requisition]);
      return enriched;
    });
  }

  async createRequisition(user: AuthUser, input: CreateRequisitionDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      await this.validateRequisitionRefs(tx, user.tenantId, input);
      if (input.salaryMin != null && input.salaryMax != null && dec(input.salaryMin).gt(dec(input.salaryMax))) {
        throw badRequest("INVALID_SALARY_RANGE", "salaryMin cannot exceed salaryMax");
      }
      if ((input.salaryMin != null && dec(input.salaryMin).lt(0)) || (input.salaryMax != null && dec(input.salaryMax).lt(0))) {
        throw badRequest("INVALID_SALARY_RANGE", "Salary values cannot be negative");
      }
      const requisition = await tx.jobRequisition.create({
        data: {
          tenantId: user.tenantId,
          title: input.title,
          departmentId: input.departmentId ?? null,
          positionId: input.positionId ?? null,
          locationId: input.locationId ?? null,
          hiringManagerEmployeeId: input.hiringManagerEmployeeId ?? null,
          employmentType: input.employmentType,
          openings: input.openings,
          description: input.description,
          requirements: input.requirements,
          salaryMin: input.salaryMin ?? null,
          salaryMax: input.salaryMax ?? null,
          currency: input.currency.toUpperCase(),
          status: input.status,
          closesAt: input.closesAt ? parseDateOnly(input.closesAt) : null,
          createdByUserId: user.userId,
        },
      });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "requisition.created",
        entityType: "JobRequisition",
        entityId: requisition.id,
        after: { title: requisition.title, status: requisition.status, openings: requisition.openings },
      });
      const [enriched] = await this.enrichRequisitions(tx, user.tenantId, [requisition]);
      return enriched;
    });
  }

  async updateRequisition(user: AuthUser, id: string, input: UpdateRequisitionDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const existing = await tx.jobRequisition.findUnique({ where: { id } });
      if (!existing || existing.tenantId !== user.tenantId) {
        throw notFound("REQUISITION_NOT_FOUND", "Job requisition not found");
      }
      await this.validateRequisitionRefs(tx, user.tenantId, input);
      const salaryMin = input.salaryMin !== undefined ? input.salaryMin : existing.salaryMin?.toString() ?? null;
      const salaryMax = input.salaryMax !== undefined ? input.salaryMax : existing.salaryMax?.toString() ?? null;
      if (salaryMin != null && salaryMax != null && dec(salaryMin).gt(dec(salaryMax))) {
        throw badRequest("INVALID_SALARY_RANGE", "salaryMin cannot exceed salaryMax");
      }
      if ((salaryMin != null && dec(salaryMin).lt(0)) || (salaryMax != null && dec(salaryMax).lt(0))) {
        throw badRequest("INVALID_SALARY_RANGE", "Salary values cannot be negative");
      }
      const updated = await tx.jobRequisition.update({
        where: { id },
        data: {
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.departmentId !== undefined ? { departmentId: input.departmentId } : {}),
          ...(input.positionId !== undefined ? { positionId: input.positionId } : {}),
          ...(input.locationId !== undefined ? { locationId: input.locationId } : {}),
          ...(input.hiringManagerEmployeeId !== undefined ? { hiringManagerEmployeeId: input.hiringManagerEmployeeId } : {}),
          ...(input.employmentType !== undefined ? { employmentType: input.employmentType } : {}),
          ...(input.openings !== undefined ? { openings: input.openings } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.requirements !== undefined ? { requirements: input.requirements } : {}),
          ...(input.salaryMin !== undefined ? { salaryMin: input.salaryMin } : {}),
          ...(input.salaryMax !== undefined ? { salaryMax: input.salaryMax } : {}),
          ...(input.currency !== undefined ? { currency: input.currency.toUpperCase() } : {}),
          ...(input.status !== undefined ? { status: input.status } : {}),
          ...(input.closesAt !== undefined ? { closesAt: input.closesAt ? parseDateOnly(input.closesAt) : null } : {}),
        },
      });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "requisition.updated",
        entityType: "JobRequisition",
        entityId: id,
        before: { title: existing.title, status: existing.status, openings: existing.openings },
        after: { title: updated.title, status: updated.status, openings: updated.openings },
      });
      const [enriched] = await this.enrichRequisitions(tx, user.tenantId, [updated]);
      return enriched;
    });
  }

  async deleteRequisition(user: AuthUser, id: string) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const existing = await tx.jobRequisition.findUnique({ where: { id } });
      if (!existing || existing.tenantId !== user.tenantId) {
        throw notFound("REQUISITION_NOT_FOUND", "Job requisition not found");
      }
      const applicationCount = await tx.application.count({ where: { requisitionId: id } });
      if (applicationCount > 0) throw conflict("REQUISITION_HAS_APPLICATIONS", "Requisition has applications and cannot be deleted");
      await tx.jobRequisition.delete({ where: { id } });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "requisition.deleted",
        entityType: "JobRequisition",
        entityId: id,
        before: { title: existing.title, status: existing.status },
      });
      return { deleted: true };
    });
  }

  private async enrichCandidates(tx: Prisma.TransactionClient, tenantId: string, rows: Awaited<ReturnType<typeof tx.candidate.findMany>>) {
    const candidateIds = rows.map((row) => row.id);
    const applications = candidateIds.length
      ? await tx.application.findMany({
          where: { tenantId, candidateId: { in: candidateIds } },
          select: { candidateId: true, status: true, stage: true },
        })
      : [];
    return rows.map((row) => {
      const apps = applications.filter((app) => app.candidateId === row.id);
      return {
        ...row,
        applicationCount: apps.length,
        activeApplicationCount: apps.filter((app) => app.status === "ACTIVE").length,
      };
    });
  }

  async listCandidates(user: AuthUser, query: TalentListQueryDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const { skip, take, page, pageSize } = pageArgs(query);
      const where: Prisma.CandidateWhereInput = {
        tenantId: user.tenantId,
        ...(query.search
          ? {
              OR: [
                { firstName: { contains: query.search, mode: "insensitive" } },
                { lastName: { contains: query.search, mode: "insensitive" } },
                { email: { contains: query.search, mode: "insensitive" } },
              ],
            }
          : {}),
      };
      const [rows, total] = await Promise.all([
        tx.candidate.findMany({ where, orderBy: { createdAt: "desc" }, skip, take }),
        tx.candidate.count({ where }),
      ]);
      return paginated(await this.enrichCandidates(tx, user.tenantId, rows), total, page, pageSize);
    });
  }

  async getCandidate(user: AuthUser, id: string) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const candidate = await tx.candidate.findUnique({ where: { id } });
      if (!candidate || candidate.tenantId !== user.tenantId) throw notFound("CANDIDATE_NOT_FOUND", "Candidate not found");
      const [enriched] = await this.enrichCandidates(tx, user.tenantId, [candidate]);
      const applications = await tx.application.findMany({ where: { tenantId: user.tenantId, candidateId: id }, orderBy: { appliedAt: "desc" } });
      const requisitionIds = [...new Set(applications.map((app) => app.requisitionId))];
      const requisitions = requisitionIds.length
        ? await tx.jobRequisition.findMany({ where: { tenantId: user.tenantId, id: { in: requisitionIds } } })
        : [];
      const reqById = new Map(requisitions.map((req) => [req.id, req]));
      return {
        ...enriched,
        applications: applications.map((app) => ({ ...app, requisition: reqById.get(app.requisitionId) ?? null })),
      };
    });
  }

  async createCandidate(user: AuthUser, input: CreateCandidateDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const email = input.email.trim().toLowerCase();
      const duplicate = await tx.candidate.findUnique({ where: { tenantId_email: { tenantId: user.tenantId, email } } });
      if (duplicate) throw conflict("CANDIDATE_EMAIL_TAKEN", "A candidate with this email already exists");
      const candidate = await tx.candidate.create({
        data: {
          tenantId: user.tenantId,
          firstName: input.firstName,
          lastName: input.lastName,
          email,
          phone: input.phone ?? null,
          source: input.source ?? null,
          resumeUrl: input.resumeUrl ?? null,
        },
      });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "candidate.created",
        entityType: "Candidate",
        entityId: candidate.id,
        after: { firstName: candidate.firstName, lastName: candidate.lastName, email: candidate.email },
      });
      return candidate;
    });
  }

  async updateCandidate(user: AuthUser, id: string, input: UpdateCandidateDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const existing = await tx.candidate.findUnique({ where: { id } });
      if (!existing || existing.tenantId !== user.tenantId) throw notFound("CANDIDATE_NOT_FOUND", "Candidate not found");
      if (input.email) {
        const email = input.email.trim().toLowerCase();
        const duplicate = await tx.candidate.findUnique({ where: { tenantId_email: { tenantId: user.tenantId, email } } });
        if (duplicate && duplicate.id !== id) throw conflict("CANDIDATE_EMAIL_TAKEN", "A candidate with this email already exists");
      }
      const updated = await tx.candidate.update({
        where: { id },
        data: {
          ...(input.firstName !== undefined ? { firstName: input.firstName } : {}),
          ...(input.lastName !== undefined ? { lastName: input.lastName } : {}),
          ...(input.email !== undefined ? { email: input.email.trim().toLowerCase() } : {}),
          ...(input.phone !== undefined ? { phone: input.phone } : {}),
          ...(input.source !== undefined ? { source: input.source } : {}),
          ...(input.resumeUrl !== undefined ? { resumeUrl: input.resumeUrl } : {}),
        },
      });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "candidate.updated",
        entityType: "Candidate",
        entityId: id,
        before: { firstName: existing.firstName, lastName: existing.lastName, email: existing.email },
        after: { firstName: updated.firstName, lastName: updated.lastName, email: updated.email },
      });
      return updated;
    });
  }

  async deleteCandidate(user: AuthUser, id: string) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const existing = await tx.candidate.findUnique({ where: { id } });
      if (!existing || existing.tenantId !== user.tenantId) throw notFound("CANDIDATE_NOT_FOUND", "Candidate not found");
      const applicationCount = await tx.application.count({ where: { candidateId: id } });
      if (applicationCount > 0) throw conflict("CANDIDATE_HAS_APPLICATIONS", "Candidate has applications and cannot be deleted");
      await tx.candidate.delete({ where: { id } });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "candidate.deleted",
        entityType: "Candidate",
        entityId: id,
        before: { firstName: existing.firstName, lastName: existing.lastName, email: existing.email },
      });
      return { deleted: true };
    });
  }

  private async enrichApplications(tx: Prisma.TransactionClient, tenantId: string, rows: Awaited<ReturnType<typeof tx.application.findMany>>) {
    const candidateIds = [...new Set(rows.map((row) => row.candidateId))];
    const requisitionIds = [...new Set(rows.map((row) => row.requisitionId))];
    const applicationIds = rows.map((row) => row.id);
    const [candidates, requisitions, interviews, offers] = await Promise.all([
      candidateIds.length ? tx.candidate.findMany({ where: { tenantId, id: { in: candidateIds } } }) : [],
      requisitionIds.length ? tx.jobRequisition.findMany({ where: { tenantId, id: { in: requisitionIds } } }) : [],
      applicationIds.length
        ? tx.interview.findMany({ where: { tenantId, applicationId: { in: applicationIds } }, orderBy: { scheduledAt: "desc" } })
        : [],
      applicationIds.length
        ? tx.offer.findMany({ where: { tenantId, applicationId: { in: applicationIds } }, orderBy: { createdAt: "desc" } })
        : [],
    ]);
    const candidateById = new Map(candidates.map((item) => [item.id, item]));
    const requisitionById = new Map(requisitions.map((item) => [item.id, item]));
    return rows.map((row) => ({
      ...row,
      candidate: candidateById.get(row.candidateId) ?? null,
      requisition: requisitionById.get(row.requisitionId) ?? null,
      interviews: interviews.filter((item) => item.applicationId === row.id),
      offers: offers
        .filter((item) => item.applicationId === row.id)
        .map((item) => ({ ...item, baseSalary: moneyString(item.baseSalary) })),
    }));
  }

  async listApplications(user: AuthUser, query: TalentListQueryDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const { skip, take, page, pageSize } = pageArgs(query);
      const where: Prisma.ApplicationWhereInput = {
        tenantId: user.tenantId,
        ...(query.status ? { status: query.status as never } : {}),
        ...(query.stage ? { stage: query.stage as never } : {}),
        ...(query.requisitionId ? { requisitionId: query.requisitionId } : {}),
        ...(query.candidateId ? { candidateId: query.candidateId } : {}),
        ...(query.applicationId ? { id: query.applicationId } : {}),
      };
      const [rows, total] = await Promise.all([
        tx.application.findMany({ where, orderBy: { appliedAt: "desc" }, skip, take }),
        tx.application.count({ where }),
      ]);
      return paginated(await this.enrichApplications(tx, user.tenantId, rows), total, page, pageSize);
    });
  }

  async getApplication(user: AuthUser, id: string) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const application = await tx.application.findUnique({ where: { id } });
      if (!application || application.tenantId !== user.tenantId) {
        throw notFound("APPLICATION_NOT_FOUND", "Application not found");
      }
      const [enriched] = await this.enrichApplications(tx, user.tenantId, [application]);
      return enriched;
    });
  }

  async createApplication(user: AuthUser, input: CreateApplicationDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const [candidate, requisition] = await Promise.all([
        tx.candidate.findUnique({ where: { id: input.candidateId } }),
        tx.jobRequisition.findUnique({ where: { id: input.requisitionId } }),
      ]);
      if (!candidate || candidate.tenantId !== user.tenantId) throw badRequest("INVALID_CANDIDATE", "Candidate not found");
      if (!requisition || requisition.tenantId !== user.tenantId) throw badRequest("INVALID_REQUISITION", "Job requisition not found");
      if (requisition.status !== "OPEN") throw badRequest("REQUISITION_NOT_OPEN", "Job requisition is not open");
      const duplicate = await tx.application.findUnique({
        where: { candidateId_requisitionId: { candidateId: input.candidateId, requisitionId: input.requisitionId } },
      });
      if (duplicate) throw conflict("APPLICATION_EXISTS", "Candidate has already applied to this requisition");
      const application = await tx.application.create({
        data: {
          tenantId: user.tenantId,
          candidateId: input.candidateId,
          requisitionId: input.requisitionId,
          stage: "APPLIED",
          status: "ACTIVE",
          notes: input.notes ?? null,
        },
      });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "application.created",
        entityType: "Application",
        entityId: application.id,
        after: { candidateId: application.candidateId, requisitionId: application.requisitionId, stage: application.stage },
      });
      const [enriched] = await this.enrichApplications(tx, user.tenantId, [application]);
      return enriched;
    });
  }

  async updateApplicationStage(user: AuthUser, id: string, input: UpdateApplicationStageDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const existing = await tx.application.findUnique({ where: { id } });
      if (!existing || existing.tenantId !== user.tenantId) {
        throw notFound("APPLICATION_NOT_FOUND", "Application not found");
      }
      if (existing.stage === "HIRED" || existing.status === "HIRED") {
        throw conflict("APPLICATION_ALREADY_HIRED", "Hired applications cannot be moved");
      }
      if (input.stage === "HIRED") {
        throw badRequest("USE_HIRE_ENDPOINT", "Hire candidates through an accepted offer using the hire endpoint");
      }
      const status =
        input.stage === "REJECTED" ? "REJECTED" : input.stage === "WITHDRAWN" ? "WITHDRAWN" : "ACTIVE";
      const updated = await tx.application.update({
        where: { id },
        data: {
          stage: input.stage,
          status,
          ...(input.notes !== undefined ? { notes: input.notes } : {}),
        },
      });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "application.stage_changed",
        entityType: "Application",
        entityId: id,
        before: { stage: existing.stage, status: existing.status },
        after: { stage: updated.stage, status: updated.status },
      });
      const [enriched] = await this.enrichApplications(tx, user.tenantId, [updated]);
      return enriched;
    });
  }

  async listInterviews(user: AuthUser, query: TalentListQueryDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const { skip, take, page, pageSize } = pageArgs(query);
      const where: Prisma.InterviewWhereInput = {
        tenantId: user.tenantId,
        ...(query.status ? { status: query.status as never } : {}),
        ...(query.applicationId ? { applicationId: query.applicationId } : {}),
      };
      const [rows, total] = await Promise.all([
        tx.interview.findMany({ where, orderBy: { scheduledAt: "desc" }, skip, take }),
        tx.interview.count({ where }),
      ]);
      const applicationIds = [...new Set(rows.map((row) => row.applicationId))];
      const interviewerIds = [...new Set(rows.map((row) => row.interviewerEmployeeId))];
      const [applications, interviewers] = await Promise.all([
        applicationIds.length ? tx.application.findMany({ where: { tenantId: user.tenantId, id: { in: applicationIds } } }) : [],
        interviewerIds.length
          ? tx.employee.findMany({
              where: { tenantId: user.tenantId, id: { in: interviewerIds } },
              select: { id: true, firstName: true, lastName: true, email: true },
            })
          : [],
      ]);
      const candidateIds = [...new Set(applications.map((app) => app.candidateId))];
      const requisitionIds = [...new Set(applications.map((app) => app.requisitionId))];
      const [candidates, requisitions] = await Promise.all([
        candidateIds.length ? tx.candidate.findMany({ where: { tenantId: user.tenantId, id: { in: candidateIds } } }) : [],
        requisitionIds.length ? tx.jobRequisition.findMany({ where: { tenantId: user.tenantId, id: { in: requisitionIds } } }) : [],
      ]);
      const candidateById = new Map(candidates.map((item) => [item.id, item]));
      const requisitionById = new Map(requisitions.map((item) => [item.id, item]));
      const applicationById = new Map(applications.map((item) => [item.id, item]));
      const interviewerById = new Map(interviewers.map((item) => [item.id, item]));
      return paginated(
        rows.map((row) => {
          const application = applicationById.get(row.applicationId) ?? null;
          return {
            ...row,
            application: application
              ? {
                  ...application,
                  candidate: candidateById.get(application.candidateId) ?? null,
                  requisition: requisitionById.get(application.requisitionId) ?? null,
                }
              : null,
            interviewer: interviewerById.get(row.interviewerEmployeeId) ?? null,
          };
        }),
        total,
        page,
        pageSize,
      );
    });
  }

  async createInterview(user: AuthUser, input: CreateInterviewDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const [application, interviewer] = await Promise.all([
        tx.application.findUnique({ where: { id: input.applicationId } }),
        tx.employee.findUnique({ where: { id: input.interviewerEmployeeId } }),
      ]);
      if (!application || application.tenantId !== user.tenantId) throw badRequest("INVALID_APPLICATION", "Application not found");
      if (application.status !== "ACTIVE") throw conflict("APPLICATION_NOT_ACTIVE", "Cannot schedule interviews for an inactive application");
      if (!interviewer || interviewer.tenantId !== user.tenantId || interviewer.deletedAt) {
        throw badRequest("INVALID_INTERVIEWER", "Interviewer not found");
      }
      const scheduledAt = new Date(input.scheduledAt);
      if (Number.isNaN(scheduledAt.getTime())) throw badRequest("INVALID_SCHEDULED_AT", "scheduledAt is invalid");
      const endsAt = new Date(scheduledAt.getTime() + input.durationMinutes * 60_000);
      const nearby = await tx.interview.findMany({
        where: {
          tenantId: user.tenantId,
          interviewerEmployeeId: input.interviewerEmployeeId,
          status: "SCHEDULED",
          scheduledAt: {
            gte: new Date(scheduledAt.getTime() - 12 * 60 * 60_000),
            lte: new Date(endsAt.getTime() + 12 * 60 * 60_000),
          },
        },
      });
      for (const existing of nearby) {
        const existingEnd = new Date(existing.scheduledAt.getTime() + existing.durationMinutes * 60_000);
        if (scheduledAt < existingEnd && existing.scheduledAt < endsAt) {
          throw conflict("INTERVIEWER_BUSY", "Interviewer already has an overlapping scheduled interview");
        }
      }
      const interview = await tx.interview.create({
        data: {
          tenantId: user.tenantId,
          applicationId: input.applicationId,
          interviewerEmployeeId: input.interviewerEmployeeId,
          scheduledAt,
          durationMinutes: input.durationMinutes,
          mode: input.mode,
          notes: input.notes ?? null,
          status: "SCHEDULED",
        },
      });
      if (application.status === "ACTIVE" && ["APPLIED", "SCREENING"].includes(application.stage)) {
        await tx.application.update({ where: { id: application.id }, data: { stage: "INTERVIEW" } });
        await this.audit.record(tx, {
          tenantId: user.tenantId,
          action: "application.stage_changed",
          entityType: "Application",
          entityId: application.id,
          before: { stage: application.stage },
          after: { stage: "INTERVIEW" },
          metadata: { reason: "interview_scheduled" },
        });
      }
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "interview.scheduled",
        entityType: "Interview",
        entityId: interview.id,
        after: {
          applicationId: interview.applicationId,
          interviewerEmployeeId: interview.interviewerEmployeeId,
          scheduledAt: scheduledAt.toISOString(),
          durationMinutes: interview.durationMinutes,
          mode: interview.mode,
        },
      });
      return interview;
    });
  }

  async submitInterviewFeedback(user: AuthUser, id: string, input: InterviewFeedbackDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const existing = await tx.interview.findUnique({ where: { id } });
      if (!existing || existing.tenantId !== user.tenantId) throw notFound("INTERVIEW_NOT_FOUND", "Interview not found");
      if (existing.status === "CANCELLED") throw conflict("INTERVIEW_CANCELLED", "Cancelled interviews cannot receive feedback");
      const updated = await tx.interview.update({
        where: { id },
        data: {
          status: "COMPLETED",
          score: input.score,
          recommendation: input.recommendation,
          feedback: input.feedback,
        },
      });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "interview.feedback_submitted",
        entityType: "Interview",
        entityId: id,
        before: { status: existing.status, score: existing.score, recommendation: existing.recommendation },
        after: { status: updated.status, score: updated.score, recommendation: updated.recommendation },
      });
      return updated;
    });
  }

  private async validateOfferRefs(
    tx: Prisma.TransactionClient,
    tenantId: string,
    input: { positionId?: string | null; departmentId?: string | null },
  ): Promise<void> {
    if (input.positionId) {
      const position = await tx.position.findUnique({ where: { id: input.positionId } });
      if (!position || position.tenantId !== tenantId) throw badRequest("INVALID_POSITION", "Position not found");
    }
    if (input.departmentId) {
      const department = await tx.department.findUnique({ where: { id: input.departmentId } });
      if (!department || department.tenantId !== tenantId) throw badRequest("INVALID_DEPARTMENT", "Department not found");
    }
  }

  private async enrichOffers(tx: Prisma.TransactionClient, tenantId: string, rows: Awaited<ReturnType<typeof tx.offer.findMany>>) {
    const applicationIds = [...new Set(rows.map((row) => row.applicationId))];
    const positionIds = [...new Set(rows.map((row) => row.positionId).filter((value): value is string => Boolean(value)))];
    const departmentIds = [...new Set(rows.map((row) => row.departmentId).filter((value): value is string => Boolean(value)))];
    const [applications, positions, departments] = await Promise.all([
      applicationIds.length ? tx.application.findMany({ where: { tenantId, id: { in: applicationIds } } }) : [],
      positionIds.length ? tx.position.findMany({ where: { tenantId, id: { in: positionIds } } }) : [],
      departmentIds.length ? tx.department.findMany({ where: { tenantId, id: { in: departmentIds } } }) : [],
    ]);
    const candidateIds = [...new Set(applications.map((app) => app.candidateId))];
    const requisitionIds = [...new Set(applications.map((app) => app.requisitionId))];
    const [candidates, requisitions] = await Promise.all([
      candidateIds.length ? tx.candidate.findMany({ where: { tenantId, id: { in: candidateIds } } }) : [],
      requisitionIds.length ? tx.jobRequisition.findMany({ where: { tenantId, id: { in: requisitionIds } } }) : [],
    ]);
    const candidateById = new Map(candidates.map((item) => [item.id, item]));
    const requisitionById = new Map(requisitions.map((item) => [item.id, item]));
    const applicationById = new Map(applications.map((item) => [item.id, item]));
    const positionById = new Map(positions.map((item) => [item.id, item]));
    const departmentById = new Map(departments.map((item) => [item.id, item]));
    return rows.map((row) => {
      const application = applicationById.get(row.applicationId) ?? null;
      return {
        ...row,
        baseSalary: moneyString(row.baseSalary),
        application: application
          ? {
              ...application,
              candidate: candidateById.get(application.candidateId) ?? null,
              requisition: requisitionById.get(application.requisitionId) ?? null,
            }
          : null,
        position: row.positionId ? positionById.get(row.positionId) ?? null : null,
        department: row.departmentId ? departmentById.get(row.departmentId) ?? null : null,
      };
    });
  }

  async listOffers(user: AuthUser, query: TalentListQueryDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const { skip, take, page, pageSize } = pageArgs(query);
      const where: Prisma.OfferWhereInput = {
        tenantId: user.tenantId,
        ...(query.status ? { status: query.status as never } : {}),
        ...(query.applicationId ? { applicationId: query.applicationId } : {}),
      };
      const [rows, total] = await Promise.all([
        tx.offer.findMany({ where, orderBy: { createdAt: "desc" }, skip, take }),
        tx.offer.count({ where }),
      ]);
      return paginated(await this.enrichOffers(tx, user.tenantId, rows), total, page, pageSize);
    });
  }

  async getOffer(user: AuthUser, id: string) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const offer = await tx.offer.findUnique({ where: { id } });
      if (!offer || offer.tenantId !== user.tenantId) throw notFound("OFFER_NOT_FOUND", "Offer not found");
      const [enriched] = await this.enrichOffers(tx, user.tenantId, [offer]);
      return enriched;
    });
  }

  async createOffer(user: AuthUser, input: CreateOfferDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const application = await tx.application.findUnique({ where: { id: input.applicationId } });
      if (!application || application.tenantId !== user.tenantId) throw badRequest("INVALID_APPLICATION", "Application not found");
      if (application.status !== "ACTIVE") throw conflict("APPLICATION_NOT_ACTIVE", "Cannot create an offer for an inactive application");
      if (CLOSED_APPLICATION_STAGES.has(application.stage) && application.stage !== "OFFER") {
        throw conflict("APPLICATION_CLOSED", "Application is no longer active in the hiring pipeline");
      }
      const requisition = await tx.jobRequisition.findUnique({ where: { id: application.requisitionId } });
      if (!requisition || requisition.tenantId !== user.tenantId) throw badRequest("INVALID_REQUISITION", "Job requisition not found");
      const activeOffer = await tx.offer.findFirst({
        where: { tenantId: user.tenantId, applicationId: input.applicationId, status: { in: [...OFFER_ACTIVE_STATUSES] as never[] } },
      });
      if (activeOffer) throw conflict("ACTIVE_OFFER_EXISTS", "An active offer already exists for this application");
      const positionId = input.positionId !== undefined ? input.positionId : requisition.positionId;
      const departmentId = input.departmentId !== undefined ? input.departmentId : requisition.departmentId;
      await this.validateOfferRefs(tx, user.tenantId, { positionId, departmentId });
      if (dec(input.baseSalary).lte(0)) throw badRequest("INVALID_BASE_SALARY", "baseSalary must be greater than zero");
      const startDate = parseDateOnly(input.startDate);
      const expiresAt = parseDateOnly(input.expiresAt);
      if (expiresAt.getTime() < todayUtc().getTime()) throw badRequest("OFFER_ALREADY_EXPIRED", "expiresAt must be today or in the future");
      const offer = await tx.offer.create({
        data: {
          tenantId: user.tenantId,
          applicationId: input.applicationId,
          positionId: positionId ?? null,
          departmentId: departmentId ?? null,
          baseSalary: input.baseSalary,
          currency: input.currency.toUpperCase(),
          startDate,
          expiresAt,
          status: "DRAFT",
          notes: input.notes ?? null,
          createdByUserId: user.userId,
        },
      });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "offer.created",
        entityType: "Offer",
        entityId: offer.id,
        after: {
          applicationId: offer.applicationId,
          baseSalary: offer.baseSalary.toString(),
          currency: offer.currency,
          startDate: input.startDate,
          expiresAt: input.expiresAt,
        },
      });
      const [enriched] = await this.enrichOffers(tx, user.tenantId, [offer]);
      return enriched;
    });
  }

  async sendOffer(user: AuthUser, id: string) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const offer = await tx.offer.findUnique({ where: { id } });
      if (!offer || offer.tenantId !== user.tenantId) throw notFound("OFFER_NOT_FOUND", "Offer not found");
      if (offer.status !== "DRAFT") throw conflict("OFFER_NOT_DRAFT", "Only DRAFT offers can be sent");
      if (offer.expiresAt.getTime() < todayUtc().getTime()) throw conflict("OFFER_EXPIRED", "The offer expiry date has passed");
      const updated = await tx.offer.update({ where: { id }, data: { status: "SENT" } });
      if (offer.applicationId) {
        const application = await tx.application.findUnique({ where: { id: offer.applicationId } });
        if (application && application.status === "ACTIVE" && application.stage !== "OFFER" && !CLOSED_APPLICATION_STAGES.has(application.stage)) {
          await tx.application.update({ where: { id: application.id }, data: { stage: "OFFER" } });
        }
      }
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "offer.sent",
        entityType: "Offer",
        entityId: id,
        before: { status: offer.status },
        after: { status: updated.status },
      });
      await this.outbox.emit(tx, {
        tenantId: user.tenantId,
        aggregateType: "Offer",
        aggregateId: id,
        eventType: "recruitment.offer_sent",
        payload: { offerId: id, applicationId: offer.applicationId },
      });
      const [enriched] = await this.enrichOffers(tx, user.tenantId, [updated]);
      return enriched;
    });
  }

  async decideOffer(user: AuthUser, id: string, input: OfferDecisionDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const offer = await tx.offer.findUnique({ where: { id } });
      if (!offer || offer.tenantId !== user.tenantId) throw notFound("OFFER_NOT_FOUND", "Offer not found");
      if (offer.status !== "SENT") throw conflict("OFFER_NOT_SENT", "Only SENT offers can be decided");
      if (offer.expiresAt.getTime() < todayUtc().getTime()) throw conflict("OFFER_EXPIRED", "The offer has expired");
      const application = await tx.application.findUnique({ where: { id: offer.applicationId } });
      if (!application || application.tenantId !== user.tenantId) throw notFound("APPLICATION_NOT_FOUND", "Application not found");
      const now = new Date();
      const updated = await tx.offer.update({
        where: { id },
        data: { status: input.decision, decidedAt: now },
      });
      if (input.decision === "DECLINED" || input.decision === "WITHDRAWN") {
        await tx.application.update({
          where: { id: application.id },
          data: {
            stage: input.decision === "DECLINED" ? "REJECTED" : "WITHDRAWN",
            status: input.decision === "DECLINED" ? "REJECTED" : "WITHDRAWN",
          },
        });
      } else if (application.status === "ACTIVE") {
        await tx.application.update({ where: { id: application.id }, data: { stage: "OFFER" } });
      }
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "offer.decided",
        entityType: "Offer",
        entityId: id,
        before: { status: offer.status },
        after: { status: updated.status },
        metadata: { note: input.note ?? null, applicationId: application.id },
      });
      await this.outbox.emit(tx, {
        tenantId: user.tenantId,
        aggregateType: "Offer",
        aggregateId: id,
        eventType: "recruitment.offer_decided",
        payload: { offerId: id, applicationId: application.id, decision: input.decision },
      });
      const [enriched] = await this.enrichOffers(tx, user.tenantId, [updated]);
      return enriched;
    });
  }

  async hireOffer(user: AuthUser, id: string, input: HireOfferDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const offer = await tx.offer.findUnique({ where: { id } });
      if (!offer || offer.tenantId !== user.tenantId) throw notFound("OFFER_NOT_FOUND", "Offer not found");
      if (offer.status !== "ACCEPTED") throw conflict("OFFER_NOT_ACCEPTED", "Only ACCEPTED offers can be hired");
      const application = await tx.application.findUnique({ where: { id: offer.applicationId } });
      if (!application || application.tenantId !== user.tenantId) throw notFound("APPLICATION_NOT_FOUND", "Application not found");
      if (application.stage === "HIRED" || application.status === "HIRED") {
        throw conflict("OFFER_ALREADY_HIRED", "This offer has already been hired");
      }
      const [candidate, requisition] = await Promise.all([
        tx.candidate.findUnique({ where: { id: application.candidateId } }),
        tx.jobRequisition.findUnique({ where: { id: application.requisitionId } }),
      ]);
      if (!candidate || candidate.tenantId !== user.tenantId) throw notFound("CANDIDATE_NOT_FOUND", "Candidate not found");
      if (!requisition || requisition.tenantId !== user.tenantId) throw notFound("REQUISITION_NOT_FOUND", "Job requisition not found");
      await this.planLimits.assertCanAddEmployee(tx, user.tenantId);
      if (input.workScheduleId) {
        const schedule = await tx.workSchedule.findUnique({ where: { id: input.workScheduleId } });
        if (!schedule || schedule.tenantId !== user.tenantId) throw badRequest("INVALID_SCHEDULE", "Work schedule not found");
      }
      let employeeNumber = input.employeeNumber?.trim() || null;
      if (employeeNumber) {
        const duplicate = await tx.employee.findUnique({
          where: { tenantId_employeeNumber: { tenantId: user.tenantId, employeeNumber } },
        });
        if (duplicate) throw conflict("EMPLOYEE_NUMBER_TAKEN", "An employee with this number already exists");
      } else {
        employeeNumber = await this.sequences.next(tx, user.tenantId, "employee", "EMP-", 4);
      }
      const email = candidate.email.trim().toLowerCase();
      const duplicateEmail = await tx.employee.findFirst({
        where: { tenantId: user.tenantId, email: { equals: email, mode: "insensitive" }, deletedAt: null },
      });
      if (duplicateEmail) throw conflict("EMPLOYEE_EMAIL_TAKEN", "An employee with this email already exists");
      const defaultSchedule = input.workScheduleId
        ? null
        : await tx.workSchedule.findFirst({ where: { tenantId: user.tenantId, isDefault: true } });
      const employee = await tx.employee.create({
        data: {
          tenantId: user.tenantId,
          employeeNumber,
          firstName: candidate.firstName,
          lastName: candidate.lastName,
          email,
          phone: candidate.phone,
          departmentId: offer.departmentId ?? requisition.departmentId,
          positionId: offer.positionId ?? requisition.positionId,
          locationId: requisition.locationId,
          managerEmployeeId: requisition.hiringManagerEmployeeId,
          workScheduleId: input.workScheduleId ?? defaultSchedule?.id ?? null,
          employmentType: requisition.employmentType,
          hireDate: offer.startDate,
          status: "ACTIVE",
        },
      });
      await tx.employmentHistory.create({
        data: {
          tenantId: user.tenantId,
          employeeId: employee.id,
          changeType: "HIRE",
          effectiveDate: offer.startDate,
          after: {
            employeeNumber,
            departmentId: employee.departmentId,
            positionId: employee.positionId,
            locationId: employee.locationId,
            managerEmployeeId: employee.managerEmployeeId,
            status: employee.status,
            source: "candidate_hire",
            offerId: offer.id,
          },
          note: `Hired from offer ${offer.id}`,
          createdByUserId: user.userId,
        },
      });
      await tx.application.update({ where: { id: application.id }, data: { stage: "HIRED", status: "HIRED" } });
      const hiredCount = await tx.application.count({
        where: { tenantId: user.tenantId, requisitionId: requisition.id, stage: "HIRED" },
      });
      if (hiredCount >= requisition.openings && requisition.status === "OPEN") {
        await tx.jobRequisition.update({ where: { id: requisition.id }, data: { status: "CLOSED" } });
      }
      const templates = await tx.onboardingTemplate.findMany({
        where: { tenantId: user.tenantId, isActive: true },
        orderBy: { createdAt: "asc" },
      });
      const template =
        templates.find((item) => item.departmentId && item.departmentId === employee.departmentId) ??
        templates.find((item) => item.departmentId === null) ??
        templates[0] ??
        null;
      let onboarding: Record<string, unknown> | null = null;
      if (template) {
        const templateTasks = await tx.onboardingTemplateTask.findMany({
          where: { tenantId: user.tenantId, templateId: template.id },
          orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
        });
        const instance = await tx.onboardingInstance.create({
          data: {
            tenantId: user.tenantId,
            employeeId: employee.id,
            templateId: template.id,
            startDate: offer.startDate,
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
              dueDate: addDays(offer.startDate, task.dueOffsetDays),
              assigneeRole: task.assigneeRole,
              status: "PENDING",
              sortOrder: task.sortOrder,
            })),
          });
        }
        onboarding = {
          id: instance.id,
          employeeId: instance.employeeId,
          templateId: instance.templateId,
          startDate: instance.startDate,
          status: instance.status,
          taskCount: templateTasks.length,
        };
      }
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "employee.hired",
        entityType: "Employee",
        entityId: employee.id,
        after: {
          employeeNumber,
          firstName: employee.firstName,
          lastName: employee.lastName,
          email: employee.email,
          departmentId: employee.departmentId,
          positionId: employee.positionId,
          hireDate: offer.startDate.toISOString().slice(0, 10),
          offerId: offer.id,
          applicationId: application.id,
        },
      });
      await this.outbox.emit(tx, {
        tenantId: user.tenantId,
        aggregateType: "Employee",
        aggregateId: employee.id,
        eventType: "recruitment.hired",
        payload: {
          employeeId: employee.id,
          employeeNumber,
          offerId: offer.id,
          applicationId: application.id,
          requisitionId: requisition.id,
          onboardingId: onboarding ? onboarding.id : null,
        },
      });
      return { offer, application: { ...application, stage: "HIRED", status: "HIRED" }, employee, onboarding };
    });
  }
}
