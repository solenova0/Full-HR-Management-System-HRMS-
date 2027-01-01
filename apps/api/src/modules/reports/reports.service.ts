import { Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { AccessService } from "../../common/access.service";
import { AuditService } from "../../common/audit.service";
import type { AuthUser } from "../../common/decorators";
import type { PaginationQueryDto, ReportQueryDto } from "../../common/dto";
import { badRequest, notFound } from "../../common/errors";
import { pageArgs, paginated } from "../../common/pagination";
import { TenantPrismaService } from "../../common/prisma/tenant-prisma.service";
import { StorageService } from "../../common/storage/storage.service";
import { addDays, formatDateOnly, parseDateOnly, round2, toCsv } from "../../common/utils";
import { renderReportPdf, renderReportXlsx } from "./report-renderers";

interface EmployeeBrief {
  employeeNumber: string;
  firstName: string;
  lastName: string;
}

export interface ReportResult {
  type: ReportQueryDto["type"];
  format: "json" | "csv" | "xlsx" | "pdf";
  from: string;
  to: string;
  generatedAt: string;
  scope: { dataScope: string; visibleEmployeeCount: number | null };
  summary: Record<string, unknown>;
  rows: Record<string, unknown>[];
}

function money(value: Prisma.Decimal | string | number | null | undefined): string {
  return new Prisma.Decimal(value ?? 0).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP).toFixed(2);
}

function decimalNumber(value: Prisma.Decimal | null | undefined): number {
  return value ? Number(value.toString()) : 0;
}

function countBy(values: string[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const value of values) out[value] = (out[value] ?? 0) + 1;
  return out;
}

const REPORT_CONTENT_TYPES: Record<ReportResult["format"], string> = {
  json: "application/json; charset=utf-8",
  csv: "text/csv; charset=utf-8",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pdf: "application/pdf",
};

function reportContentType(format: string): string {
  return REPORT_CONTENT_TYPES[format as ReportResult["format"]] ?? "application/octet-stream";
}

@Injectable()
export class ReportsService {
  constructor(
    private readonly tenantPrisma: TenantPrismaService,
    private readonly access: AccessService,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
  ) {}

  private scopeSummary(user: AuthUser, scopeIds: string[] | null) {
    return { dataScope: user.dataScope, visibleEmployeeCount: scopeIds === null ? null : scopeIds.length };
  }

  private resolveRange(query: ReportQueryDto): { from: Date; to: Date; nextDay: Date } {
    const today = parseDateOnly(formatDateOnly(new Date()));
    const to = query.to ? parseDateOnly(query.to) : today;
    let from: Date;
    if (query.from) {
      from = parseDateOnly(query.from);
    } else if (query.type === "HEADCOUNT") {
      from = to;
    } else if (query.type === "ATTENDANCE") {
      from = new Date(Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), 1));
    } else {
      from = new Date(Date.UTC(to.getUTCFullYear(), 0, 1));
    }
    if (from.getTime() > to.getTime()) {
      throw badRequest("INVALID_DATE_RANGE", "from cannot be after to");
    }
    return { from, to, nextDay: addDays(to, 1) };
  }

  private async employeeLookup(
    tx: Prisma.TransactionClient,
    tenantId: string,
    employeeIds: string[],
  ): Promise<Map<string, EmployeeBrief>> {
    const unique = [...new Set(employeeIds)];
    if (unique.length === 0) return new Map();
    const employees = await tx.employee.findMany({
      where: { tenantId, id: { in: unique } },
      select: { id: true, employeeNumber: true, firstName: true, lastName: true },
    });
    return new Map(
      employees.map((employee) => [
        employee.id,
        { employeeNumber: employee.employeeNumber, firstName: employee.firstName, lastName: employee.lastName },
      ]),
    );
  }

  private async departmentLookup(tx: Prisma.TransactionClient, tenantId: string) {
    const departments = await tx.department.findMany({ where: { tenantId }, select: { id: true, name: true } });
    return new Map(departments.map((department) => [department.id, department.name]));
  }

  private async buildReport(user: AuthUser, query: ReportQueryDto): Promise<ReportResult> {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const { from, to, nextDay } = this.resolveRange(query);
      const scopeIds = await this.access.visibleEmployeeIds(tx, user);
      const scope = this.scopeSummary(user, scopeIds);
      const base = {
        type: query.type,
        format: query.format,
        from: formatDateOnly(from),
        to: formatDateOnly(to),
        generatedAt: new Date().toISOString(),
        scope,
      };
      if (query.type === "HEADCOUNT") {
        const employees = await tx.employee.findMany({
          where: {
            tenantId: user.tenantId,
            deletedAt: null,
            hireDate: { lte: to },
            OR: [{ terminationDate: null }, { terminationDate: { gt: to } }],
            ...(scopeIds !== null ? { id: { in: scopeIds } } : {}),
          },
          select: { status: true, employmentType: true, departmentId: true },
        });
        const departmentNames = await this.departmentLookup(tx, user.tenantId);
        const byDepartment = new Map<string | null, number>();
        for (const employee of employees) {
          byDepartment.set(employee.departmentId, (byDepartment.get(employee.departmentId) ?? 0) + 1);
        }
        const rows = [...byDepartment.entries()]
          .map(([departmentId, headcount]) => ({
            departmentId: departmentId ?? "",
            departmentName: departmentId ? (departmentNames.get(departmentId) ?? "Unknown") : "Unassigned",
            headcount,
          }))
          .sort((a, b) => b.headcount - a.headcount || a.departmentName.localeCompare(b.departmentName));
        return {
          ...base,
          summary: {
            totalHeadcount: employees.length,
            byStatus: countBy(employees.map((employee) => employee.status)),
            byEmploymentType: countBy(employees.map((employee) => employee.employmentType)),
          },
          rows,
        };
      }
      if (query.type === "TURNOVER") {
        const activeBase: Prisma.EmployeeWhereInput = {
          tenantId: user.tenantId,
          deletedAt: null,
          ...(scopeIds !== null ? { id: { in: scopeIds } } : {}),
        };
        const [headcountStart, activeEnd, terminated] = await Promise.all([
          tx.employee.count({
            where: {
              ...activeBase,
              hireDate: { lte: from },
              OR: [{ terminationDate: null }, { terminationDate: { gt: from } }],
            },
          }),
          tx.employee.findMany({
            where: {
              ...activeBase,
              hireDate: { lte: to },
              OR: [{ terminationDate: null }, { terminationDate: { gt: to } }],
            },
            select: { departmentId: true },
          }),
          tx.employee.findMany({
            where: { ...activeBase, terminationDate: { gte: from, lte: to } },
            select: { departmentId: true },
          }),
        ]);
        const departmentNames = await this.departmentLookup(tx, user.tenantId);
        const keys = new Set<string | null>([
          ...activeEnd.map((employee) => employee.departmentId),
          ...terminated.map((employee) => employee.departmentId),
        ]);
        const rows = [...keys]
          .map((departmentId) => {
            const headcount = activeEnd.filter((employee) => employee.departmentId === departmentId).length;
            const terminatedCount = terminated.filter((employee) => employee.departmentId === departmentId).length;
            return {
              departmentId: departmentId ?? "",
              departmentName: departmentId ? (departmentNames.get(departmentId) ?? "Unknown") : "Unassigned",
              headcount,
              terminated: terminatedCount,
              turnoverRatePercent: headcount > 0 ? round2((terminatedCount / headcount) * 100) : 0,
            };
          })
          .sort((a, b) => b.turnoverRatePercent - a.turnoverRatePercent || a.departmentName.localeCompare(b.departmentName));
        const average = round2((headcountStart + activeEnd.length) / 2);
        return {
          ...base,
          summary: {
            headcountStart,
            headcountEnd: activeEnd.length,
            averageHeadcount: average,
            terminated: terminated.length,
            turnoverRatePercent: average > 0 ? round2((terminated.length / average) * 100) : 0,
          },
          rows,
        };
      }
      if (query.type === "ATTENDANCE") {
        const grouped = await tx.attendanceDailySummary.groupBy({
          by: ["employeeId"],
          where: {
            tenantId: user.tenantId,
            date: { gte: from, lte: to },
            ...(scopeIds !== null ? { employeeId: { in: scopeIds } } : {}),
          },
          _count: { _all: true },
          _sum: { workedMinutes: true, overtimeMinutes: true },
        });
        const employeeIds = grouped.map((row) => row.employeeId);
        const employees = await this.employeeLookup(tx, user.tenantId, employeeIds);
        const rows = grouped
          .map((row) => {
            const employee = employees.get(row.employeeId);
            return {
              employeeId: row.employeeId,
              employeeNumber: employee?.employeeNumber ?? "",
              employeeName: employee ? `${employee.firstName} ${employee.lastName}` : "Unknown",
              days: row._count._all,
              workedMinutes: row._sum.workedMinutes ?? 0,
              overtimeMinutes: row._sum.overtimeMinutes ?? 0,
            };
          })
          .sort((a, b) => b.workedMinutes - a.workedMinutes);
        return {
          ...base,
          summary: {
            employees: rows.length,
            employeeDays: rows.reduce((sum, row) => sum + row.days, 0),
            totalWorkedMinutes: rows.reduce((sum, row) => sum + row.workedMinutes, 0),
            totalOvertimeMinutes: rows.reduce((sum, row) => sum + row.overtimeMinutes, 0),
          },
          rows,
        };
      }
      if (query.type === "LEAVE") {
        const requests = await tx.leaveRequest.findMany({
          where: {
            tenantId: user.tenantId,
            startDate: { lte: to },
            endDate: { gte: from },
            ...(scopeIds !== null ? { employeeId: { in: scopeIds } } : {}),
          },
          select: { employeeId: true, leaveTypeId: true, status: true, totalDays: true },
        });
        const employees = await this.employeeLookup(
          tx,
          user.tenantId,
          requests.map((request) => request.employeeId),
        );
        const leaveTypes = await tx.leaveType.findMany({
          where: { tenantId: user.tenantId },
          select: { id: true, name: true },
        });
        const leaveTypeNames = new Map(leaveTypes.map((type) => [type.id, type.name]));
        const byType = new Map<string, { requests: number; days: number }>();
        const byEmployee = new Map<
          string,
          { requests: number; days: number; approvedDays: number; pendingDays: number }
        >();
        for (const request of requests) {
          const days = decimalNumber(request.totalDays);
          const typeEntry = byType.get(request.leaveTypeId) ?? { requests: 0, days: 0 };
          typeEntry.requests += 1;
          typeEntry.days += days;
          byType.set(request.leaveTypeId, typeEntry);
          const employeeEntry =
            byEmployee.get(request.employeeId) ?? { requests: 0, days: 0, approvedDays: 0, pendingDays: 0 };
          employeeEntry.requests += 1;
          employeeEntry.days += days;
          if (request.status === "APPROVED") employeeEntry.approvedDays += days;
          if (request.status === "PENDING") employeeEntry.pendingDays += days;
          byEmployee.set(request.employeeId, employeeEntry);
        }
        const rows = [...byEmployee.entries()]
          .map(([employeeId, entry]) => {
            const employee = employees.get(employeeId);
            return {
              employeeId,
              employeeNumber: employee?.employeeNumber ?? "",
              employeeName: employee ? `${employee.firstName} ${employee.lastName}` : "Unknown",
              requests: entry.requests,
              days: round2(entry.days),
              approvedDays: round2(entry.approvedDays),
              pendingDays: round2(entry.pendingDays),
            };
          })
          .sort((a, b) => b.days - a.days);
        return {
          ...base,
          summary: {
            totalRequests: requests.length,
            totalDays: round2(requests.reduce((sum, request) => sum + decimalNumber(request.totalDays), 0)),
            byStatus: countBy(requests.map((request) => request.status)),
            byType: [...byType.entries()].map(([leaveTypeId, entry]) => ({
              leaveTypeId,
              leaveTypeName: leaveTypeNames.get(leaveTypeId) ?? "Unknown",
              requests: entry.requests,
              days: round2(entry.days),
            })),
          },
          rows,
        };
      }
      if (query.type === "PAYROLL") {
        const grouped = await tx.payslip.groupBy({
          by: ["employeeId"],
          where: {
            tenantId: user.tenantId,
            periodStart: { lte: to },
            periodEnd: { gte: from },
            ...(scopeIds !== null ? { employeeId: { in: scopeIds } } : {}),
          },
          _count: { _all: true },
          _sum: { grossPay: true, totalDeductions: true, netPay: true },
        });
        const employees = await this.employeeLookup(
          tx,
          user.tenantId,
          grouped.map((row) => row.employeeId),
        );
        const tenant = await tx.tenant.findUnique({ where: { id: user.tenantId }, select: { currency: true } });
        let totalGross = new Prisma.Decimal(0);
        let totalDeductions = new Prisma.Decimal(0);
        let totalNet = new Prisma.Decimal(0);
        const rows = grouped
          .map((row) => {
            const employee = employees.get(row.employeeId);
            totalGross = totalGross.add(row._sum.grossPay ?? 0);
            totalDeductions = totalDeductions.add(row._sum.totalDeductions ?? 0);
            totalNet = totalNet.add(row._sum.netPay ?? 0);
            return {
              employeeId: row.employeeId,
              employeeNumber: employee?.employeeNumber ?? "",
              employeeName: employee ? `${employee.firstName} ${employee.lastName}` : "Unknown",
              payslips: row._count._all,
              grossPay: money(row._sum.grossPay),
              totalDeductions: money(row._sum.totalDeductions),
              netPay: money(row._sum.netPay),
            };
          })
          .sort((a, b) => Number(b.netPay) - Number(a.netPay));
        return {
          ...base,
          summary: {
            payslips: rows.reduce((sum, row) => sum + row.payslips, 0),
            employees: rows.length,
            totalGross: money(totalGross),
            totalDeductions: money(totalDeductions),
            totalNet: money(totalNet),
            currency: tenant?.currency ?? "USD",
          },
          rows,
        };
      }
      if (query.type === "RECRUITMENT") {
        const requisitions = await tx.jobRequisition.findMany({
          where: {
            tenantId: user.tenantId,
            createdAt: { gte: from, lt: nextDay },
            ...(scopeIds !== null ? { hiringManagerEmployeeId: { in: scopeIds } } : {}),
          },
          select: { id: true, title: true, status: true, openings: true },
        });
        const requisitionIds = requisitions.map((requisition) => requisition.id);
        const applications = await tx.application.findMany({
          where: { tenantId: user.tenantId, requisitionId: { in: requisitionIds } },
          select: { id: true, requisitionId: true, status: true, stage: true, appliedAt: true },
        });
        const applicationIds = applications.map((application) => application.id);
        const acceptedOffers = await tx.offer.findMany({
          where: {
            tenantId: user.tenantId,
            applicationId: { in: applicationIds },
            status: "ACCEPTED",
            decidedAt: { gte: from, lt: nextDay },
          },
          select: { applicationId: true },
        });
        const applicationReq = new Map(applications.map((application) => [application.id, application.requisitionId]));
        const acceptedByReq = new Map<string, number>();
        for (const offer of acceptedOffers) {
          const reqId = applicationReq.get(offer.applicationId);
          if (reqId) acceptedByReq.set(reqId, (acceptedByReq.get(reqId) ?? 0) + 1);
        }
        const rows = requisitions.map((requisition) => {
          const reqApps = applications.filter(
            (application) =>
              application.requisitionId === requisition.id &&
              application.appliedAt.getTime() >= from.getTime() &&
              application.appliedAt.getTime() < nextDay.getTime(),
          );
          return {
            requisitionId: requisition.id,
            title: requisition.title,
            status: requisition.status,
            openings: requisition.openings,
            applications: reqApps.length,
            inPipeline: reqApps.filter((application) => application.status === "ACTIVE").length,
            hired: reqApps.filter((application) => application.status === "HIRED" || application.stage === "HIRED").length,
            offersAccepted: acceptedByReq.get(requisition.id) ?? 0,
          };
        });
        return {
          ...base,
          summary: {
            requisitions: rows.length,
            openRequisitions: rows.filter((row) => row.status === "OPEN").length,
            openings: rows.reduce((sum, row) => sum + row.openings, 0),
            applications: rows.reduce((sum, row) => sum + row.applications, 0),
            hired: rows.reduce((sum, row) => sum + row.hired, 0),
            offersAccepted: rows.reduce((sum, row) => sum + row.offersAccepted, 0),
          },
          rows,
        };
      }
      if (query.type === "TRAINING") {
        const sessions = await tx.trainingSession.findMany({
          where: { tenantId: user.tenantId, startsAt: { gte: from, lt: nextDay } },
          select: { id: true, courseId: true, title: true, startsAt: true, status: true },
          orderBy: { startsAt: "asc" },
        });
        const sessionIds = sessions.map((session) => session.id);
        const enrollments = await tx.trainingEnrollment.findMany({
          where: {
            tenantId: user.tenantId,
            sessionId: { in: sessionIds },
            ...(scopeIds !== null ? { employeeId: { in: scopeIds } } : {}),
          },
          select: { sessionId: true, status: true, certificateId: true },
        });
        const courses = await tx.trainingCourse.findMany({
          where: { tenantId: user.tenantId, id: { in: sessions.map((session) => session.courseId) } },
          select: { id: true, title: true, code: true },
        });
        const courseMap = new Map(courses.map((course) => [course.id, course]));
        const enrollmentsBySession = new Map<string, { enrolled: number; completed: number; noShow: number; certificates: number }>();
        for (const enrollment of enrollments) {
          const entry =
            enrollmentsBySession.get(enrollment.sessionId) ?? { enrolled: 0, completed: 0, noShow: 0, certificates: 0 };
          entry.enrolled += 1;
          if (enrollment.status === "COMPLETED") entry.completed += 1;
          if (enrollment.status === "NO_SHOW") entry.noShow += 1;
          if (enrollment.certificateId) entry.certificates += 1;
          enrollmentsBySession.set(enrollment.sessionId, entry);
        }
        const visibleSessions = scopeIds === null ? sessions : sessions.filter((session) => enrollmentsBySession.has(session.id));
        const rows = visibleSessions.map((session) => {
          const course = courseMap.get(session.courseId);
          const entry = enrollmentsBySession.get(session.id) ?? { enrolled: 0, completed: 0, noShow: 0, certificates: 0 };
          return {
            sessionId: session.id,
            courseCode: course?.code ?? "",
            courseTitle: course?.title ?? "Unknown",
            sessionTitle: session.title,
            startsAt: session.startsAt.toISOString(),
            status: session.status,
            enrolled: entry.enrolled,
            completed: entry.completed,
            noShow: entry.noShow,
            certificates: entry.certificates,
          };
        });
        return {
          ...base,
          summary: {
            sessions: rows.length,
            enrollments: rows.reduce((sum, row) => sum + row.enrolled, 0),
            completed: rows.reduce((sum, row) => sum + row.completed, 0),
            noShows: rows.reduce((sum, row) => sum + row.noShow, 0),
            certificates: rows.reduce((sum, row) => sum + row.certificates, 0),
          },
          rows,
        };
      }
      if (query.type === "OFFBOARDING") {
        const instances = await tx.offboardingInstance.findMany({
          where: {
            tenantId: user.tenantId,
            lastWorkingDate: { gte: from, lte: to },
            ...(scopeIds !== null ? { employeeId: { in: scopeIds } } : {}),
          },
          select: { id: true, employeeId: true, lastWorkingDate: true, reason: true, status: true, completedAt: true },
          orderBy: { lastWorkingDate: "desc" },
        });
        const instanceIds = instances.map((instance) => instance.id);
        const [tasks, interviews, employees] = await Promise.all([
          instanceIds.length
            ? tx.offboardingTask.findMany({
                where: { tenantId: user.tenantId, offboardingId: { in: instanceIds } },
                select: { offboardingId: true, status: true },
              })
            : Promise.resolve([]),
          instanceIds.length
            ? tx.exitInterview.findMany({
                where: { tenantId: user.tenantId, offboardingId: { in: instanceIds } },
                select: { offboardingId: true, rehireEligible: true },
              })
            : Promise.resolve([]),
          this.employeeLookup(tx, user.tenantId, instances.map((instance) => instance.employeeId)),
        ]);
        const interviewByInstance = new Map(interviews.map((interview) => [interview.offboardingId, interview]));
        const rows = instances.map((instance) => {
          const employee = employees.get(instance.employeeId);
          const instanceTasks = tasks.filter((task) => task.offboardingId === instance.id);
          const completedTasks = instanceTasks.filter((task) => task.status === "COMPLETED").length;
          const interview = interviewByInstance.get(instance.id);
          return {
            offboardingId: instance.id,
            employeeId: instance.employeeId,
            employeeNumber: employee?.employeeNumber ?? "",
            employeeName: employee ? `${employee.firstName} ${employee.lastName}` : "Unknown",
            lastWorkingDate: formatDateOnly(instance.lastWorkingDate),
            reason: instance.reason,
            status: instance.status,
            completedAt: instance.completedAt ? instance.completedAt.toISOString() : null,
            totalTasks: instanceTasks.length,
            completedTasks,
            progressPercent: instanceTasks.length > 0 ? Math.round((completedTasks / instanceTasks.length) * 100) : 0,
            exitInterviewRecorded: Boolean(interview),
            rehireEligible: interview?.rehireEligible ?? null,
          };
        });
        const totalTasks = rows.reduce((sum, row) => sum + row.totalTasks, 0);
        const completedTasks = rows.reduce((sum, row) => sum + row.completedTasks, 0);
        return {
          ...base,
          summary: {
            total: rows.length,
            completed: rows.filter((row) => row.status === "COMPLETED").length,
            inProgress: rows.filter((row) => row.status === "IN_PROGRESS").length,
            pending: rows.filter((row) => row.status === "PENDING").length,
            cancelled: rows.filter((row) => row.status === "CANCELLED").length,
            totalTasks,
            completedTasks,
            exitInterviewsRecorded: rows.filter((row) => row.exitInterviewRecorded).length,
            byStatus: countBy(rows.map((row) => row.status)),
          },
          rows,
        };
      }
      const [goals, reviews] = await Promise.all([
        tx.goal.findMany({
          where: {
            tenantId: user.tenantId,
            createdAt: { gte: from, lt: nextDay },
            ...(scopeIds !== null ? { employeeId: { in: scopeIds } } : {}),
          },
          select: { employeeId: true, progress: true },
        }),
        tx.performanceReview.findMany({
          where: {
            tenantId: user.tenantId,
            createdAt: { gte: from, lt: nextDay },
            ...(scopeIds !== null ? { employeeId: { in: scopeIds } } : {}),
          },
          select: { employeeId: true, status: true, overallRating: true },
        }),
      ]);
      const employeeIds = [...new Set([...goals.map((goal) => goal.employeeId), ...reviews.map((review) => review.employeeId)])];
      const employees = await this.employeeLookup(tx, user.tenantId, employeeIds);
      const rows = employeeIds
        .map((employeeId) => {
          const employee = employees.get(employeeId);
          const employeeGoals = goals.filter((goal) => goal.employeeId === employeeId);
          const employeeReviews = reviews.filter((review) => review.employeeId === employeeId);
          const rated = employeeReviews.filter((review) => review.overallRating !== null);
          const ratingSum = rated.reduce((sum, review) => sum.add(review.overallRating ?? 0), new Prisma.Decimal(0));
          return {
            employeeId,
            employeeNumber: employee?.employeeNumber ?? "",
            employeeName: employee ? `${employee.firstName} ${employee.lastName}` : "Unknown",
            goals: employeeGoals.length,
            avgProgress:
              employeeGoals.length > 0
                ? round2(employeeGoals.reduce((sum, goal) => sum + goal.progress, 0) / employeeGoals.length)
                : 0,
            reviews: employeeReviews.length,
            finalizedReviews: employeeReviews.filter((review) => review.status === "FINALIZED").length,
            avgRating: rated.length > 0 ? round2(Number(ratingSum.toString()) / rated.length) : null,
          };
        })
        .sort((a, b) => a.employeeName.localeCompare(b.employeeName));
      const allRated = reviews.filter((review) => review.overallRating !== null);
      const ratingSum = allRated.reduce((sum, review) => sum.add(review.overallRating ?? 0), new Prisma.Decimal(0));
      return {
        ...base,
        summary: {
          goals: goals.length,
          avgProgress: goals.length > 0 ? round2(goals.reduce((sum, goal) => sum + goal.progress, 0) / goals.length) : 0,
          reviews: reviews.length,
          finalizedReviews: reviews.filter((review) => review.status === "FINALIZED").length,
          avgRating: allRated.length > 0 ? round2(Number(ratingSum.toString()) / allRated.length) : null,
          byReviewStatus: countBy(reviews.map((review) => review.status)),
        },
        rows,
      };
    });
  }

  async run(user: AuthUser, query: ReportQueryDto): Promise<ReportResult> {
    return this.buildReport(user, query);
  }

  async csv(user: AuthUser, query: ReportQueryDto): Promise<string> {
    const report = await this.buildReport(user, query);
    return toCsv(report.rows);
  }

  private renderArtifact(report: ReportResult): { body: Buffer; fileName: string; contentType: string } {
    const fileName = `${report.type.toLowerCase()}-${report.from}-to-${report.to}.${report.format}`;
    const contentType = reportContentType(report.format);
    let body: Buffer;
    if (report.format === "csv") {
      body = Buffer.from(toCsv(report.rows), "utf8");
    } else if (report.format === "xlsx") {
      body = renderReportXlsx(report);
    } else if (report.format === "pdf") {
      body = renderReportPdf(report);
    } else {
      body = Buffer.from(JSON.stringify(report, null, 2), "utf8");
    }
    return { body, fileName, contentType };
  }

  async artifact(user: AuthUser, query: ReportQueryDto) {
    return this.renderArtifact(await this.buildReport(user, query));
  }

  async dashboard(user: AuthUser) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const today = parseDateOnly(formatDateOnly(new Date()));
      const scopeIds = await this.access.visibleEmployeeIds(tx, user);
      const employeeScope = scopeIds !== null ? { employeeId: { in: scopeIds } } : {};
      const [headcount, pendingLeaveRequests, openRequisitions, todayAttendance] = await Promise.all([
        tx.employee.count({
          where: {
            tenantId: user.tenantId,
            deletedAt: null,
            status: { not: "TERMINATED" },
            ...(scopeIds !== null ? { id: { in: scopeIds } } : {}),
          },
        }),
        tx.leaveRequest.count({ where: { tenantId: user.tenantId, status: "PENDING", ...employeeScope } }),
        tx.jobRequisition.count({
          where: {
            tenantId: user.tenantId,
            status: "OPEN",
            ...(scopeIds !== null ? { hiringManagerEmployeeId: { in: scopeIds } } : {}),
          },
        }),
        tx.attendanceDailySummary.findMany({
          where: { tenantId: user.tenantId, date: today, ...employeeScope },
          select: { status: true },
        }),
      ]);
      const present = todayAttendance.filter((row) =>
        ["PRESENT", "LATE", "HALF_DAY"].includes(row.status),
      ).length;
      const absent = todayAttendance.filter((row) => row.status === "ABSENT").length;
      return {
        asOf: formatDateOnly(today),
        scope: this.scopeSummary(user, scopeIds),
        headcount,
        pendingLeaveRequests,
        openRequisitions,
        attendanceToday: { recorded: todayAttendance.length, present, absent },
      };
    });
  }

  async createExport(user: AuthUser, query: ReportQueryDto) {
    const report = await this.buildReport(user, query);
    const created = await this.tenantPrisma.run(user.tenantId, async (tx) => {
      return tx.reportExport.create({
        data: {
          tenantId: user.tenantId,
          reportType: report.type,
          format: report.format,
          status: "PENDING",
          filters: { from: report.from, to: report.to },
          requestedByUserId: user.userId,
        },
      });
    });
    const storageKey = `reports/${user.tenantId}/${created.id}.${report.format}`;
    const { body, fileName, contentType } = this.renderArtifact(report);
    try {
      await this.storage.put(storageKey, body, contentType);
      return await this.tenantPrisma.run(user.tenantId, async (tx) => {
        const updated = await tx.reportExport.update({
          where: { id: created.id },
          data: {
            status: "COMPLETED",
            fileName,
            storageKey,
            rowCount: report.rows.length,
            completedAt: new Date(),
          },
        });
        await this.audit.record(tx, {
          tenantId: user.tenantId,
          action: "report.exported",
          entityType: "ReportExport",
          entityId: updated.id,
          after: {
            reportType: updated.reportType,
            format: updated.format,
            fileName: updated.fileName,
            rowCount: updated.rowCount,
          },
        });
        return updated;
      });
    } catch (error) {
      try {
        await this.tenantPrisma.run(user.tenantId, async (tx) => {
          await tx.reportExport.update({ where: { id: created.id }, data: { status: "FAILED" } });
        });
      } catch {
        // Preserve the original export failure.
      }
      throw error;
    }
  }

  async listExports(user: AuthUser, query: PaginationQueryDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const { skip, take, page, pageSize } = pageArgs(query);
      const where = { tenantId: user.tenantId, requestedByUserId: user.userId };
      const [rows, total] = await Promise.all([
        tx.reportExport.findMany({ where, orderBy: { createdAt: "desc" }, skip, take }),
        tx.reportExport.count({ where }),
      ]);
      return paginated(rows, total, page, pageSize);
    });
  }

  async getExport(user: AuthUser, id: string) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const row = await tx.reportExport.findUnique({ where: { id } });
      if (!row || row.tenantId !== user.tenantId || row.requestedByUserId !== user.userId) {
        throw notFound("REPORT_EXPORT_NOT_FOUND", "Report export not found");
      }
      return row;
    });
  }

  async downloadExport(user: AuthUser, id: string) {
    const row = await this.getExport(user, id);
    if (row.status !== "COMPLETED" || !row.storageKey) {
      throw badRequest("EXPORT_NOT_READY", "Report export is not ready for download");
    }
    const stream = await this.storage.get(row.storageKey);
    const chunks: Buffer[] = [];
    for await (const chunk of stream) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array | string));
    }
    return {
      body: Buffer.concat(chunks),
      fileName: row.fileName ?? `report-${row.id}.${row.format}`,
      contentType: reportContentType(row.format),
    };
  }
}
