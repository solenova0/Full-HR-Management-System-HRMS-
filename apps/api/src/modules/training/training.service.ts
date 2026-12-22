import { Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { AccessService } from "../../common/access.service";
import { AuditService } from "../../common/audit.service";
import type { AuthUser } from "../../common/decorators";
import type {
  CompleteTrainingDto,
  CreateTrainingCourseDto,
  CreateTrainingSessionDto,
  EnrollTrainingDto,
  TalentListQueryDto,
  UpdateTrainingCourseDto,
  UpdateTrainingSessionDto,
} from "../../common/dto";
import { badRequest, conflict, forbidden, notFound } from "../../common/errors";
import { NumberSequenceService } from "../../common/number-sequence.service";
import { OutboxService } from "../../common/outbox.service";
import { pageArgs, paginated } from "../../common/pagination";
import { TenantPrismaService } from "../../common/prisma/tenant-prisma.service";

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

const COURSE_STATUSES = ["DRAFT", "ACTIVE", "ARCHIVED"];
const SESSION_STATUSES = ["SCHEDULED", "IN_PROGRESS", "COMPLETED", "CANCELLED"];
const ENROLLMENT_STATUSES = ["ENROLLED", "COMPLETED", "NO_SHOW", "CANCELLED"];

function decimalString(value: Prisma.Decimal | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  return new Prisma.Decimal(value).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP).toFixed(2);
}

function parseDateTime(value: string, code: string): Date {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) throw badRequest(code, "Invalid date-time value");
  return parsed;
}

@Injectable()
export class TrainingService {
  constructor(
    private readonly tenantPrisma: TenantPrismaService,
    private readonly audit: AuditService,
    private readonly access: AccessService,
    private readonly sequences: NumberSequenceService,
    private readonly outbox: OutboxService,
  ) {}

  private hasManage(user: AuthUser): boolean {
    return user.permissions.includes("training:manage");
  }

  private serializeCourse<T extends { durationHours: Prisma.Decimal }>(course: T) {
    return { ...course, durationHours: decimalString(course.durationHours) };
  }

  private async scopedEmployeeIds(tx: Prisma.TransactionClient, user: AuthUser, query: TalentListQueryDto): Promise<string[] | null> {
    let ids: string[] | null;
    if (this.hasManage(user)) {
      ids = await this.access.visibleEmployeeIds(tx, user);
    } else {
      ids = user.employeeId ? [user.employeeId] : [];
    }
    if (query.employeeId) {
      ids = ids === null ? [query.employeeId] : ids.filter((id) => id === query.employeeId);
    }
    if (query.search) {
      const search = query.search;
      const matches = await tx.employee.findMany({
        where: {
          tenantId: user.tenantId,
          ...(ids !== null ? { id: { in: ids } } : {}),
          OR: [
            { firstName: { contains: search, mode: "insensitive" } },
            { lastName: { contains: search, mode: "insensitive" } },
            { employeeNumber: { contains: search, mode: "insensitive" } },
            { email: { contains: search, mode: "insensitive" } },
          ],
        },
        select: { id: true },
      });
      ids = matches.map((item) => item.id);
    }
    return ids;
  }

  private async courseDetail(tx: Prisma.TransactionClient, tenantId: string, id: string) {
    const course = await tx.trainingCourse.findUnique({ where: { id } });
    if (!course || course.tenantId !== tenantId) throw notFound("COURSE_NOT_FOUND", "Training course not found");
    const sessions = await tx.trainingSession.findMany({ where: { tenantId, courseId: id }, orderBy: { startsAt: "asc" } });
    const sessionIds = sessions.map((session) => session.id);
    const enrollments = sessionIds.length
      ? await tx.trainingEnrollment.findMany({ where: { tenantId, sessionId: { in: sessionIds } }, select: { sessionId: true, status: true } })
      : [];
    return {
      ...this.serializeCourse(course),
      sessions: sessions.map((session) => {
        const sessionEnrollments = enrollments.filter((item) => item.sessionId === session.id);
        return {
          ...session,
          enrollmentCount: sessionEnrollments.filter((item) => item.status !== "CANCELLED").length,
          completedCount: sessionEnrollments.filter((item) => item.status === "COMPLETED").length,
        };
      }),
    };
  }

  async listCourses(user: AuthUser, query: TalentListQueryDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const { skip, take, page, pageSize } = pageArgs(query);
      if (query.status && !COURSE_STATUSES.includes(query.status)) return paginated([], 0, page, pageSize);
      const where: Prisma.TrainingCourseWhereInput = {
        tenantId: user.tenantId,
        ...(query.status ? { status: query.status as never } : {}),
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
        tx.trainingCourse.findMany({ where, orderBy: { createdAt: "desc" }, skip, take }),
        tx.trainingCourse.count({ where }),
      ]);
      const courseIds = rows.map((row) => row.id);
      const sessions = courseIds.length
        ? await tx.trainingSession.findMany({ where: { tenantId: user.tenantId, courseId: { in: courseIds } }, select: { courseId: true } })
        : [];
      return paginated(
        rows.map((row) => ({
          ...this.serializeCourse(row),
          sessionCount: sessions.filter((session) => session.courseId === row.id).length,
        })),
        total,
        page,
        pageSize,
      );
    });
  }

  async getCourse(user: AuthUser, id: string) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => this.courseDetail(tx, user.tenantId, id));
  }

  private async validateCourseRef(tx: Prisma.TransactionClient, tenantId: string, courseId: string) {
    const course = await tx.trainingCourse.findUnique({ where: { id: courseId } });
    if (!course || course.tenantId !== tenantId) throw badRequest("INVALID_COURSE", "Training course not found");
    return course;
  }

  async createCourse(user: AuthUser, input: CreateTrainingCourseDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const duplicate = await tx.trainingCourse.findUnique({ where: { tenantId_code: { tenantId: user.tenantId, code: input.code } } });
      if (duplicate) throw conflict("COURSE_CODE_TAKEN", "A training course with this code already exists");
      const course = await tx.trainingCourse.create({
        data: {
          tenantId: user.tenantId,
          title: input.title,
          code: input.code,
          description: input.description ?? null,
          category: input.category ?? null,
          durationHours: input.durationHours,
          isMandatory: input.isMandatory,
          status: input.status,
        },
      });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "training_course.created",
        entityType: "TrainingCourse",
        entityId: course.id,
        after: { title: course.title, code: course.code, status: course.status, durationHours: course.durationHours.toString() },
      });
      return this.courseDetail(tx, user.tenantId, course.id);
    });
  }

  async updateCourse(user: AuthUser, id: string, input: UpdateTrainingCourseDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const existing = await tx.trainingCourse.findUnique({ where: { id } });
      if (!existing || existing.tenantId !== user.tenantId) throw notFound("COURSE_NOT_FOUND", "Training course not found");
      if (input.code !== undefined && input.code !== existing.code) {
        const duplicate = await tx.trainingCourse.findUnique({ where: { tenantId_code: { tenantId: user.tenantId, code: input.code } } });
        if (duplicate && duplicate.id !== id) throw conflict("COURSE_CODE_TAKEN", "A training course with this code already exists");
      }
      const updated = await tx.trainingCourse.update({
        where: { id },
        data: {
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.code !== undefined ? { code: input.code } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.category !== undefined ? { category: input.category } : {}),
          ...(input.durationHours !== undefined ? { durationHours: input.durationHours } : {}),
          ...(input.isMandatory !== undefined ? { isMandatory: input.isMandatory } : {}),
          ...(input.status !== undefined ? { status: input.status } : {}),
        },
      });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "training_course.updated",
        entityType: "TrainingCourse",
        entityId: id,
        before: { title: existing.title, code: existing.code, status: existing.status, durationHours: existing.durationHours.toString() },
        after: { title: updated.title, code: updated.code, status: updated.status, durationHours: updated.durationHours.toString() },
      });
      return this.courseDetail(tx, user.tenantId, id);
    });
  }

  async deleteCourse(user: AuthUser, id: string) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const existing = await tx.trainingCourse.findUnique({ where: { id } });
      if (!existing || existing.tenantId !== user.tenantId) throw notFound("COURSE_NOT_FOUND", "Training course not found");
      const sessionCount = await tx.trainingSession.count({ where: { tenantId: user.tenantId, courseId: id } });
      if (sessionCount > 0) throw conflict("COURSE_IN_USE", "Training course has sessions; archive it instead of deleting");
      await tx.trainingCourse.delete({ where: { id } });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "training_course.deleted",
        entityType: "TrainingCourse",
        entityId: id,
        before: { title: existing.title, code: existing.code, status: existing.status },
      });
      return { deleted: true };
    });
  }

  private async enrichSessions(tx: Prisma.TransactionClient, tenantId: string, rows: Awaited<ReturnType<typeof tx.trainingSession.findMany>>) {
    const courseIds = [...new Set(rows.map((row) => row.courseId))];
    const sessionIds = rows.map((row) => row.id);
    const [courses, enrollments] = await Promise.all([
      courseIds.length ? tx.trainingCourse.findMany({ where: { tenantId, id: { in: courseIds } } }) : [],
      sessionIds.length
        ? tx.trainingEnrollment.findMany({
            where: { tenantId, sessionId: { in: sessionIds } },
            select: { sessionId: true, status: true },
          })
        : [],
    ]);
    const courseById = new Map(courses.map((course) => [course.id, this.serializeCourse(course)]));
    return rows.map((row) => {
      const sessionEnrollments = enrollments.filter((item) => item.sessionId === row.id);
      return {
        ...row,
        course: courseById.get(row.courseId) ?? null,
        enrollmentCount: sessionEnrollments.filter((item) => item.status !== "CANCELLED").length,
        completedCount: sessionEnrollments.filter((item) => item.status === "COMPLETED").length,
      };
    });
  }

  private async sessionDetail(tx: Prisma.TransactionClient, tenantId: string, id: string) {
    const session = await tx.trainingSession.findUnique({ where: { id } });
    if (!session || session.tenantId !== tenantId) throw notFound("SESSION_NOT_FOUND", "Training session not found");
    const [course, enrollments] = await Promise.all([
      tx.trainingCourse.findUnique({ where: { id: session.courseId } }),
      tx.trainingEnrollment.findMany({ where: { tenantId, sessionId: id }, orderBy: { createdAt: "asc" } }),
    ]);
    const employeeIds = [...new Set(enrollments.map((item) => item.employeeId))];
    const enrollmentIds = enrollments.map((item) => item.id);
    const [employees, certificates] = await Promise.all([
      employeeIds.length ? tx.employee.findMany({ where: { tenantId, id: { in: employeeIds } }, select: EMPLOYEE_SUMMARY_SELECT }) : [],
      enrollmentIds.length ? tx.trainingCertificate.findMany({ where: { tenantId, enrollmentId: { in: enrollmentIds } } }) : [],
    ]);
    const employeeById = new Map(employees.map((item) => [item.id, item]));
    const certificateByEnrollment = new Map(certificates.map((item) => [item.enrollmentId, item]));
    return {
      ...session,
      course: course ? this.serializeCourse(course) : null,
      enrollments: enrollments.map((enrollment) => ({
        ...enrollment,
        score: decimalString(enrollment.score),
        employee: employeeById.get(enrollment.employeeId) ?? null,
        certificate: certificateByEnrollment.get(enrollment.id) ?? null,
      })),
      enrollmentCount: enrollments.filter((item) => item.status !== "CANCELLED").length,
      completedCount: enrollments.filter((item) => item.status === "COMPLETED").length,
    };
  }

  async listSessions(user: AuthUser, query: TalentListQueryDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const { skip, take, page, pageSize } = pageArgs(query);
      if (query.status && !SESSION_STATUSES.includes(query.status)) return paginated([], 0, page, pageSize);
      const where: Prisma.TrainingSessionWhereInput = {
        tenantId: user.tenantId,
        ...(query.status ? { status: query.status as never } : {}),
        ...(query.courseId ? { courseId: query.courseId } : {}),
        ...(query.search ? { title: { contains: query.search, mode: "insensitive" } } : {}),
      };
      const [rows, total] = await Promise.all([
        tx.trainingSession.findMany({ where, orderBy: { startsAt: "desc" }, skip, take }),
        tx.trainingSession.count({ where }),
      ]);
      return paginated(await this.enrichSessions(tx, user.tenantId, rows), total, page, pageSize);
    });
  }

  async getSession(user: AuthUser, id: string) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => this.sessionDetail(tx, user.tenantId, id));
  }

  async createSession(user: AuthUser, input: CreateTrainingSessionDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const course = await this.validateCourseRef(tx, user.tenantId, input.courseId);
      if (course.status === "ARCHIVED") throw conflict("COURSE_ARCHIVED", "Cannot schedule sessions for an archived course");
      const startsAt = parseDateTime(input.startsAt, "INVALID_SESSION_TIMES");
      const endsAt = parseDateTime(input.endsAt, "INVALID_SESSION_TIMES");
      if (startsAt.getTime() >= endsAt.getTime()) {
        throw badRequest("INVALID_SESSION_TIMES", "endsAt must be after startsAt");
      }
      const session = await tx.trainingSession.create({
        data: {
          tenantId: user.tenantId,
          courseId: input.courseId,
          title: input.title,
          startsAt,
          endsAt,
          location: input.location ?? null,
          capacity: input.capacity ?? null,
          status: "SCHEDULED",
        },
      });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "training_session.created",
        entityType: "TrainingSession",
        entityId: session.id,
        after: {
          courseId: session.courseId,
          title: session.title,
          startsAt: startsAt.toISOString(),
          endsAt: endsAt.toISOString(),
          capacity: session.capacity,
        },
      });
      return this.sessionDetail(tx, user.tenantId, session.id);
    });
  }

  async updateSession(user: AuthUser, id: string, input: UpdateTrainingSessionDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const existing = await tx.trainingSession.findUnique({ where: { id } });
      if (!existing || existing.tenantId !== user.tenantId) throw notFound("SESSION_NOT_FOUND", "Training session not found");
      if (input.courseId !== undefined) {
        const course = await this.validateCourseRef(tx, user.tenantId, input.courseId);
        if (course.status === "ARCHIVED") throw conflict("COURSE_ARCHIVED", "Cannot schedule sessions for an archived course");
      }
      const startsAt = input.startsAt !== undefined ? parseDateTime(input.startsAt, "INVALID_SESSION_TIMES") : existing.startsAt;
      const endsAt = input.endsAt !== undefined ? parseDateTime(input.endsAt, "INVALID_SESSION_TIMES") : existing.endsAt;
      if (startsAt.getTime() >= endsAt.getTime()) {
        throw badRequest("INVALID_SESSION_TIMES", "endsAt must be after startsAt");
      }
      if (input.capacity !== undefined) {
        const activeCount = await tx.trainingEnrollment.count({
          where: { tenantId: user.tenantId, sessionId: id, status: { not: "CANCELLED" } },
        });
        if (input.capacity < activeCount) {
          throw conflict("CAPACITY_BELOW_ENROLLED", "Capacity cannot be lower than the number of active enrollments");
        }
      }
      const updated = await tx.trainingSession.update({
        where: { id },
        data: {
          ...(input.courseId !== undefined ? { courseId: input.courseId } : {}),
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.startsAt !== undefined ? { startsAt } : {}),
          ...(input.endsAt !== undefined ? { endsAt } : {}),
          ...(input.location !== undefined ? { location: input.location } : {}),
          ...(input.capacity !== undefined ? { capacity: input.capacity } : {}),
          ...(input.status !== undefined ? { status: input.status } : {}),
        },
      });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "training_session.updated",
        entityType: "TrainingSession",
        entityId: id,
        before: { title: existing.title, status: existing.status, startsAt: existing.startsAt.toISOString(), capacity: existing.capacity },
        after: { title: updated.title, status: updated.status, startsAt: updated.startsAt.toISOString(), capacity: updated.capacity },
      });
      return this.sessionDetail(tx, user.tenantId, id);
    });
  }

  async deleteSession(user: AuthUser, id: string) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const existing = await tx.trainingSession.findUnique({ where: { id } });
      if (!existing || existing.tenantId !== user.tenantId) throw notFound("SESSION_NOT_FOUND", "Training session not found");
      const enrollmentCount = await tx.trainingEnrollment.count({ where: { tenantId: user.tenantId, sessionId: id } });
      if (enrollmentCount > 0) throw conflict("SESSION_HAS_ENROLLMENTS", "Training session has enrollments; cancel it instead");
      await tx.trainingSession.delete({ where: { id } });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "training_session.deleted",
        entityType: "TrainingSession",
        entityId: id,
        before: { courseId: existing.courseId, title: existing.title, status: existing.status },
      });
      return { deleted: true };
    });
  }

  private async enrichEnrollments(tx: Prisma.TransactionClient, tenantId: string, rows: Awaited<ReturnType<typeof tx.trainingEnrollment.findMany>>) {
    const sessionIds = [...new Set(rows.map((row) => row.sessionId))];
    const employeeIds = [...new Set(rows.map((row) => row.employeeId))];
    const enrollmentIds = rows.map((row) => row.id);
    const [sessions, employees, certificates] = await Promise.all([
      sessionIds.length ? tx.trainingSession.findMany({ where: { tenantId, id: { in: sessionIds } } }) : [],
      employeeIds.length ? tx.employee.findMany({ where: { tenantId, id: { in: employeeIds } }, select: EMPLOYEE_SUMMARY_SELECT }) : [],
      enrollmentIds.length ? tx.trainingCertificate.findMany({ where: { tenantId, enrollmentId: { in: enrollmentIds } } }) : [],
    ]);
    const courseIds = [...new Set(sessions.map((session) => session.courseId))];
    const courses = courseIds.length ? await tx.trainingCourse.findMany({ where: { tenantId, id: { in: courseIds } } }) : [];
    const courseById = new Map(courses.map((course) => [course.id, this.serializeCourse(course)]));
    const sessionById = new Map(
      sessions.map((session) => [session.id, { ...session, course: courseById.get(session.courseId) ?? null }]),
    );
    const employeeById = new Map(employees.map((item) => [item.id, item]));
    const certificateByEnrollment = new Map(certificates.map((item) => [item.enrollmentId, item]));
    return rows.map((row) => ({
      ...row,
      score: decimalString(row.score),
      session: sessionById.get(row.sessionId) ?? null,
      employee: employeeById.get(row.employeeId) ?? null,
      certificate: certificateByEnrollment.get(row.id) ?? null,
    }));
  }

  async listEnrollments(user: AuthUser, query: TalentListQueryDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const { skip, take, page, pageSize } = pageArgs(query);
      if (query.status && !ENROLLMENT_STATUSES.includes(query.status)) return paginated([], 0, page, pageSize);
      const employeeIds = await this.scopedEmployeeIds(tx, user, query);
      const where: Prisma.TrainingEnrollmentWhereInput = {
        tenantId: user.tenantId,
        ...(query.status ? { status: query.status as never } : {}),
        ...(query.sessionId ? { sessionId: query.sessionId } : {}),
        ...(employeeIds !== null ? { employeeId: { in: employeeIds } } : {}),
      };
      const [rows, total] = await Promise.all([
        tx.trainingEnrollment.findMany({ where, orderBy: { createdAt: "desc" }, skip, take }),
        tx.trainingEnrollment.count({ where }),
      ]);
      return paginated(await this.enrichEnrollments(tx, user.tenantId, rows), total, page, pageSize);
    });
  }

  async getEnrollment(user: AuthUser, id: string) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const enrollment = await tx.trainingEnrollment.findUnique({ where: { id } });
      if (!enrollment || enrollment.tenantId !== user.tenantId) throw notFound("ENROLLMENT_NOT_FOUND", "Training enrollment not found");
      if (this.hasManage(user)) {
        await this.access.assertVisible(tx, user, enrollment.employeeId);
      } else if (enrollment.employeeId !== user.employeeId) {
        throw forbidden("ENROLLMENT_FORBIDDEN", "You can only view your own training enrollments");
      }
      const [enriched] = await this.enrichEnrollments(tx, user.tenantId, [enrollment]);
      return enriched;
    });
  }

  async enroll(user: AuthUser, input: EnrollTrainingDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const manage = this.hasManage(user);
      const targetEmployeeId = input.employeeId ?? user.employeeId;
      if (!targetEmployeeId) throw badRequest("EMPLOYEE_PROFILE_NOT_FOUND", "No employee profile is linked to your account");
      if (!manage && targetEmployeeId !== user.employeeId) {
        throw forbidden("ENROLLMENT_FORBIDDEN", "You can only enroll yourself in training");
      }
      const employee = await tx.employee.findUnique({ where: { id: targetEmployeeId } });
      if (!employee || employee.tenantId !== user.tenantId || employee.deletedAt) {
        throw badRequest("INVALID_EMPLOYEE", "Employee not found");
      }
      if (employee.status === "TERMINATED") throw conflict("EMPLOYEE_TERMINATED", "Terminated employees cannot enroll in training");
      const session = await tx.trainingSession.findUnique({ where: { id: input.sessionId } });
      if (!session || session.tenantId !== user.tenantId) throw badRequest("INVALID_SESSION", "Training session not found");
      if (session.status === "COMPLETED" || session.status === "CANCELLED") {
        throw conflict("SESSION_CLOSED", "Completed or cancelled sessions cannot accept enrollments");
      }
      if (session.capacity !== null) {
        const activeCount = await tx.trainingEnrollment.count({
          where: { tenantId: user.tenantId, sessionId: session.id, status: { not: "CANCELLED" } },
        });
        if (activeCount >= session.capacity) throw conflict("SESSION_FULL", "Training session is at capacity");
      }
      const duplicate = await tx.trainingEnrollment.findUnique({
        where: { sessionId_employeeId: { sessionId: session.id, employeeId: targetEmployeeId } },
      });
      if (duplicate) throw conflict("ALREADY_ENROLLED", "Employee is already enrolled in this training session");
      const enrollment = await tx.trainingEnrollment.create({
        data: {
          tenantId: user.tenantId,
          sessionId: session.id,
          employeeId: targetEmployeeId,
          status: "ENROLLED",
        },
      });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "training.enrolled",
        entityType: "TrainingEnrollment",
        entityId: enrollment.id,
        after: { sessionId: enrollment.sessionId, employeeId: enrollment.employeeId, status: enrollment.status },
      });
      await this.outbox.emit(tx, {
        tenantId: user.tenantId,
        aggregateType: "TrainingEnrollment",
        aggregateId: enrollment.id,
        eventType: "training.enrolled",
        payload: { enrollmentId: enrollment.id, sessionId: enrollment.sessionId, employeeId: enrollment.employeeId },
      });
      const [enriched] = await this.enrichEnrollments(tx, user.tenantId, [enrollment]);
      return enriched;
    });
  }

  async completeEnrollment(user: AuthUser, id: string, input: CompleteTrainingDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const enrollment = await tx.trainingEnrollment.findUnique({ where: { id } });
      if (!enrollment || enrollment.tenantId !== user.tenantId) throw notFound("ENROLLMENT_NOT_FOUND", "Training enrollment not found");
      const manage = this.hasManage(user);
      if (!manage && enrollment.employeeId !== user.employeeId) {
        throw forbidden("ENROLLMENT_FORBIDDEN", "You can only update your own training enrollments");
      }
      if (enrollment.status !== "ENROLLED") throw conflict("ENROLLMENT_CLOSED", "Training enrollment is already finalized");
      const certificate =
        input.status === "COMPLETED"
          ? await tx.trainingCertificate.create({
              data: {
                tenantId: user.tenantId,
                enrollmentId: id,
                number: await this.sequences.next(tx, user.tenantId, "training_certificate", "CERT-", 5),
                issuedAt: new Date(),
              },
            })
          : null;
      const updated = await tx.trainingEnrollment.update({
        where: { id },
        data: {
          status: input.status,
          score: input.status === "COMPLETED" && input.score !== undefined ? input.score : null,
          completedAt: input.status === "COMPLETED" ? new Date() : null,
          certificateId: certificate ? certificate.id : null,
        },
      });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: input.status === "COMPLETED" ? "training.completed" : "training.enrollment_updated",
        entityType: "TrainingEnrollment",
        entityId: id,
        before: { status: enrollment.status },
        after: { status: updated.status, score: updated.score?.toString() ?? null, certificateNumber: certificate?.number ?? null },
      });
      if (certificate) {
        await this.outbox.emit(tx, {
          tenantId: user.tenantId,
          aggregateType: "TrainingEnrollment",
          aggregateId: id,
          eventType: "training.completed",
          payload: {
            enrollmentId: id,
            employeeId: updated.employeeId,
            sessionId: updated.sessionId,
            certificateId: certificate.id,
            certificateNumber: certificate.number,
          },
        });
      }
      const [enriched] = await this.enrichEnrollments(tx, user.tenantId, [updated]);
      return { enrollment: enriched, certificate };
    });
  }

  private async enrichCertificates(tx: Prisma.TransactionClient, tenantId: string, rows: Awaited<ReturnType<typeof tx.trainingCertificate.findMany>>) {
    const enrollmentIds = [...new Set(rows.map((row) => row.enrollmentId))];
    const enrollments = enrollmentIds.length ? await tx.trainingEnrollment.findMany({ where: { tenantId, id: { in: enrollmentIds } } }) : [];
    const sessionIds = [...new Set(enrollments.map((item) => item.sessionId))];
    const employeeIds = [...new Set(enrollments.map((item) => item.employeeId))];
    const [sessions, employees] = await Promise.all([
      sessionIds.length ? tx.trainingSession.findMany({ where: { tenantId, id: { in: sessionIds } } }) : [],
      employeeIds.length ? tx.employee.findMany({ where: { tenantId, id: { in: employeeIds } }, select: EMPLOYEE_SUMMARY_SELECT }) : [],
    ]);
    const courseIds = [...new Set(sessions.map((session) => session.courseId))];
    const courses = courseIds.length ? await tx.trainingCourse.findMany({ where: { tenantId, id: { in: courseIds } } }) : [];
    const courseById = new Map(courses.map((course) => [course.id, this.serializeCourse(course)]));
    const sessionById = new Map(
      sessions.map((session) => [session.id, { ...session, course: courseById.get(session.courseId) ?? null }]),
    );
    const employeeById = new Map(employees.map((item) => [item.id, item]));
    const enrollmentById = new Map(
      enrollments.map((enrollment) => [
        enrollment.id,
        {
          ...enrollment,
          score: decimalString(enrollment.score),
          session: sessionById.get(enrollment.sessionId) ?? null,
          employee: employeeById.get(enrollment.employeeId) ?? null,
        },
      ]),
    );
    return rows.map((row) => ({
      ...row,
      enrollment: enrollmentById.get(row.enrollmentId) ?? null,
    }));
  }

  async listCertificates(user: AuthUser, query: TalentListQueryDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const { skip, take, page, pageSize } = pageArgs(query);
      let employeeIds: string[] | null;
      if (this.hasManage(user)) {
        employeeIds = await this.scopedEmployeeIds(tx, user, query);
      } else {
        if (query.employeeId && query.employeeId !== user.employeeId) return paginated([], 0, page, pageSize);
        employeeIds = user.employeeId ? [user.employeeId] : [];
      }
      const enrollments = await tx.trainingEnrollment.findMany({
        where: {
          tenantId: user.tenantId,
          ...(employeeIds !== null ? { employeeId: { in: employeeIds } } : {}),
        },
        select: { id: true },
      });
      const enrollmentIds = enrollments.map((item) => item.id);
      const where: Prisma.TrainingCertificateWhereInput = {
        tenantId: user.tenantId,
        enrollmentId: { in: enrollmentIds },
        ...(query.search ? { number: { contains: query.search, mode: "insensitive" } } : {}),
      };
      const [rows, total] = await Promise.all([
        tx.trainingCertificate.findMany({ where, orderBy: { issuedAt: "desc" }, skip, take }),
        tx.trainingCertificate.count({ where }),
      ]);
      return paginated(await this.enrichCertificates(tx, user.tenantId, rows), total, page, pageSize);
    });
  }

  async getCertificate(user: AuthUser, id: string) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const certificate = await tx.trainingCertificate.findUnique({ where: { id } });
      if (!certificate || certificate.tenantId !== user.tenantId) throw notFound("CERTIFICATE_NOT_FOUND", "Training certificate not found");
      const enrollment = await tx.trainingEnrollment.findUnique({ where: { id: certificate.enrollmentId } });
      if (!enrollment || enrollment.tenantId !== user.tenantId) throw notFound("CERTIFICATE_NOT_FOUND", "Training certificate not found");
      if (this.hasManage(user)) {
        await this.access.assertVisible(tx, user, enrollment.employeeId);
      } else if (enrollment.employeeId !== user.employeeId) {
        throw forbidden("CERTIFICATE_FORBIDDEN", "You can only view your own training certificates");
      }
      const [enriched] = await this.enrichCertificates(tx, user.tenantId, [certificate]);
      return enriched;
    });
  }
}
