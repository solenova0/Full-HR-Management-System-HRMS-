import { Prisma } from "@prisma/client";
import type { AuthUser } from "../../common/decorators";
import { TrainingService } from "./training.service";

const tenantId = "22222222-2222-4222-8222-222222222222";
const employeeId = "emp-1";

const manager: AuthUser = {
  userId: "user-manager",
  tenantId,
  membershipId: "membership-manager",
  sessionId: "session-manager",
  email: "manager@example.com",
  firstName: "Morgan",
  lastName: "Lee",
  roles: [{ id: "role-1", slug: "hr-admin", name: "HR Admin", dataScope: "TENANT" }],
  permissions: ["training:manage"],
  dataScope: "TENANT",
  employeeId: "emp-manager",
};

const selfUser: AuthUser = {
  ...manager,
  userId: "user-1",
  membershipId: "membership-1",
  sessionId: "session-1",
  email: "employee@example.com",
  roles: [],
  permissions: ["training:read"],
  dataScope: "SELF",
  employeeId,
};

const course = {
  id: "course-1",
  tenantId,
  title: "Security Awareness",
  code: "SEC-101",
  description: null,
  category: "Compliance",
  durationHours: new Prisma.Decimal("8.50"),
  isMandatory: true,
  status: "ACTIVE",
  createdAt: new Date("2027-01-01T08:00:00.000Z"),
};

const session = {
  id: "session-1",
  tenantId,
  courseId: course.id,
  title: "January cohort",
  startsAt: new Date("2027-01-10T09:00:00.000Z"),
  endsAt: new Date("2027-01-10T17:00:00.000Z"),
  location: "Room A",
  capacity: 2,
  status: "SCHEDULED",
  createdAt: new Date("2027-01-01T09:00:00.000Z"),
};

const employee = {
  id: employeeId,
  tenantId,
  employeeNumber: "EMP-001",
  firstName: "Alex",
  lastName: "Kim",
  email: "alex@example.com",
  departmentId: "dept-1",
  positionId: "pos-1",
  status: "ACTIVE",
  deletedAt: null,
};

const enrollmentRow = {
  id: "enrollment-1",
  tenantId,
  sessionId: session.id,
  employeeId,
  status: "ENROLLED",
  score: null,
  completedAt: null,
  certificateId: null,
  createdAt: new Date("2027-01-02T09:00:00.000Z"),
};

function makeHarness() {
  const tx = {
    trainingCourse: {
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue(null),
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    trainingSession: {
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue(null),
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    trainingEnrollment: {
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue(null),
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn(),
      update: jest.fn(),
    },
    trainingCertificate: {
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue(null),
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn(),
    },
    employee: { findMany: jest.fn().mockResolvedValue([]), findUnique: jest.fn().mockResolvedValue(null) },
  };
  const tenantPrisma = { run: jest.fn((_tenantId: string, callback: (client: typeof tx) => unknown) => callback(tx)) };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const access = {
    visibleEmployeeIds: jest.fn().mockResolvedValue(null),
    assertVisible: jest.fn().mockResolvedValue(undefined),
  };
  const sequences = { next: jest.fn().mockResolvedValue("CERT-00001") };
  const outbox = { emit: jest.fn().mockResolvedValue(undefined) };
  const service = new TrainingService(tenantPrisma as never, audit as never, access as never, sequences as never, outbox as never);
  return { service, tx, tenantPrisma, audit, access, sequences, outbox };
}

function withEnrichedEnrollment(tx: ReturnType<typeof makeHarness>["tx"], enrollment: unknown) {
  tx.trainingSession.findMany.mockResolvedValue([session]);
  tx.employee.findMany.mockResolvedValue([
    {
      id: employee.id,
      employeeNumber: employee.employeeNumber,
      firstName: employee.firstName,
      lastName: employee.lastName,
      email: employee.email,
      departmentId: employee.departmentId,
      positionId: employee.positionId,
      status: employee.status,
    },
  ]);
  tx.trainingCertificate.findMany.mockResolvedValue([]);
  tx.trainingCourse.findMany.mockResolvedValue([course]);
  return enrollment;
}

describe("TrainingService", () => {
  it("lists courses with serialized hours, session counts, and filters", async () => {
    const { service, tx } = makeHarness();
    tx.trainingCourse.findMany.mockResolvedValue([course]);
    tx.trainingCourse.count.mockResolvedValue(1);
    tx.trainingSession.findMany.mockResolvedValue([{ courseId: course.id }, { courseId: course.id }]);

    const result = await service.listCourses(manager, { page: 1, pageSize: 10, search: "security" } as never);
    expect(result.meta).toEqual({ page: 1, pageSize: 10, total: 1, totalPages: 1 });
    expect(result.data[0]).toEqual(expect.objectContaining({ id: course.id, durationHours: "8.50", sessionCount: 2 }));
    expect(tx.trainingCourse.findMany).toHaveBeenCalledWith({
      where: {
        tenantId,
        OR: [
          { title: { contains: "security", mode: "insensitive" } },
          { code: { contains: "security", mode: "insensitive" } },
        ],
      },
      orderBy: { createdAt: "desc" },
      skip: 0,
      take: 10,
    });

    const empty = await service.listCourses(manager, { status: "UNKNOWN" } as never);
    expect(empty).toEqual({ data: [], meta: { page: 1, pageSize: 20, total: 0, totalPages: 1 } });
  });

  it("creates courses with audit logging and rejects duplicate codes", async () => {
    const { service, tx, audit } = makeHarness();
    tx.trainingCourse.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce(course);
    tx.trainingCourse.create.mockResolvedValue(course);

    const result = await service.createCourse(manager, {
      title: course.title,
      code: course.code,
      durationHours: 8.5,
      isMandatory: true,
      status: "ACTIVE",
    } as never);

    expect(tx.trainingCourse.create).toHaveBeenCalledWith({
      data: {
        tenantId,
        title: course.title,
        code: course.code,
        description: null,
        category: null,
        durationHours: 8.5,
        isMandatory: true,
        status: "ACTIVE",
      },
    });
    expect(audit.record).toHaveBeenCalledWith(tx, expect.objectContaining({ action: "training_course.created", entityId: course.id }));
    expect(result).toEqual(expect.objectContaining({ id: course.id, durationHours: "8.50", sessions: [] }));

    tx.trainingCourse.findUnique.mockResolvedValueOnce(course);
    await expect(service.createCourse(manager, { title: "Other", code: course.code } as never)).rejects.toThrow(
      "A training course with this code already exists",
    );
  });

  it("updates and deletes courses while protecting courses with sessions", async () => {
    const { service, tx, audit } = makeHarness();
    const updatedCourse = { ...course, title: "Updated", durationHours: new Prisma.Decimal(9) };
    tx.trainingCourse.findUnique.mockResolvedValueOnce(course).mockResolvedValueOnce(updatedCourse);
    tx.trainingCourse.update.mockResolvedValue(updatedCourse);

    const updated = await service.updateCourse(manager, course.id, { title: "Updated", durationHours: 9 } as never);
    expect(tx.trainingCourse.update).toHaveBeenCalledWith({
      where: { id: course.id },
      data: { title: "Updated", durationHours: 9 },
    });
    expect(audit.record).toHaveBeenCalledWith(tx, expect.objectContaining({ action: "training_course.updated" }));
    expect(updated).toEqual(expect.objectContaining({ title: "Updated", durationHours: "9.00" }));

    tx.trainingCourse.findUnique.mockReset();
    tx.trainingCourse.findUnique.mockResolvedValue(course);
    tx.trainingSession.count.mockResolvedValue(1);
    await expect(service.deleteCourse(manager, course.id)).rejects.toThrow("Training course has sessions; archive it instead of deleting");

    tx.trainingSession.count.mockResolvedValue(0);
    tx.trainingCourse.delete.mockResolvedValue(course);
    await expect(service.deleteCourse(manager, course.id)).resolves.toEqual({ deleted: true });
    expect(tx.trainingCourse.delete).toHaveBeenCalledWith({ where: { id: course.id } });
  });

  it("creates sessions only for active courses with valid time ranges", async () => {
    const { service, tx, audit } = makeHarness();
    tx.trainingCourse.findUnique.mockResolvedValueOnce(course);
    tx.trainingSession.findUnique.mockResolvedValue(session);
    tx.trainingSession.create.mockResolvedValue(session);

    await expect(
      service.createSession(manager, { courseId: course.id, title: "Session", startsAt: "2027-01-10T17:00:00.000Z", endsAt: "2027-01-10T09:00:00.000Z" } as never),
    ).rejects.toThrow("endsAt must be after startsAt");

    jest.useFakeTimers();
    try {
      tx.trainingCourse.findUnique.mockResolvedValueOnce(course).mockResolvedValueOnce(course);
      const created = await service.createSession(manager, {
        courseId: course.id,
        title: "Session",
        startsAt: "2027-01-10T09:00:00.000Z",
        endsAt: "2027-01-10T17:00:00.000Z",
        location: "Room A",
        capacity: 2,
      } as never);
      expect(tx.trainingSession.create).toHaveBeenCalledWith({
        data: {
          tenantId,
          courseId: course.id,
          title: "Session",
          startsAt: new Date("2027-01-10T09:00:00.000Z"),
          endsAt: new Date("2027-01-10T17:00:00.000Z"),
          location: "Room A",
          capacity: 2,
          status: "SCHEDULED",
        },
      });
      expect(audit.record).toHaveBeenCalledWith(tx, expect.objectContaining({ action: "training_session.created" }));
      expect(created).toEqual(expect.objectContaining({ id: session.id, course: expect.objectContaining({ durationHours: "8.50" }) }));
    } finally {
      jest.useRealTimers();
    }

    tx.trainingCourse.findUnique.mockReset();
    tx.trainingCourse.findUnique.mockResolvedValue({ ...course, status: "ARCHIVED" });
    await expect(
      service.createSession(manager, { courseId: course.id, title: "Blocked", startsAt: "2027-01-10T09:00:00Z", endsAt: "2027-01-10T10:00:00Z" } as never),
    ).rejects.toThrow("Cannot schedule sessions for an archived course");
  });

  it("validates session capacity updates against active enrollments", async () => {
    const { service, tx } = makeHarness();
    tx.trainingSession.findUnique.mockResolvedValueOnce(session);
    tx.trainingEnrollment.count.mockResolvedValue(2);

    await expect(service.updateSession(manager, session.id, { capacity: 1 } as never)).rejects.toThrow(
      "Capacity cannot be lower than the number of active enrollments",
    );

    tx.trainingEnrollment.count.mockResolvedValue(1);
    tx.trainingSession.update.mockResolvedValue({ ...session, capacity: 1 });
    tx.trainingSession.findUnique.mockResolvedValueOnce(session).mockResolvedValueOnce({ ...session, capacity: 1 });
    tx.trainingCourse.findUnique.mockResolvedValue(course);
    const updated = await service.updateSession(manager, session.id, { capacity: 1 } as never);
    expect(updated).toEqual(expect.objectContaining({ capacity: 1 }));
  });

  it("enrolls employees with scope, status, capacity, and duplicate checks", async () => {
    const { service, tx, audit, outbox } = makeHarness();
    tx.employee.findUnique.mockResolvedValue(employee);
    tx.trainingSession.findUnique.mockResolvedValue(session);
    tx.trainingEnrollment.count.mockResolvedValue(0);
    tx.trainingEnrollment.findUnique.mockResolvedValue(null);
    tx.trainingEnrollment.create.mockResolvedValue(enrollmentRow);
    withEnrichedEnrollment(tx, enrollmentRow);

    const result = await service.enroll(selfUser, { sessionId: session.id } as never);
    expect(tx.trainingEnrollment.create).toHaveBeenCalledWith({
      data: { tenantId, sessionId: session.id, employeeId, status: "ENROLLED" },
    });
    expect(audit.record).toHaveBeenCalledWith(tx, expect.objectContaining({ action: "training.enrolled" }));
    expect(outbox.emit).toHaveBeenCalledWith(tx, {
      tenantId,
      aggregateType: "TrainingEnrollment",
      aggregateId: enrollmentRow.id,
      eventType: "training.enrolled",
      payload: { enrollmentId: enrollmentRow.id, sessionId: session.id, employeeId },
    });
    expect(result).toEqual(expect.objectContaining({ id: enrollmentRow.id, employee: expect.objectContaining({ id: employeeId }) }));

    await expect(service.enroll(selfUser, { sessionId: session.id, employeeId: "emp-2" } as never)).rejects.toThrow(
      "You can only enroll yourself in training",
    );
    tx.trainingEnrollment.create.mockClear();
    tx.employee.findUnique.mockResolvedValue({ ...employee, status: "TERMINATED" });
    await expect(service.enroll(selfUser, { sessionId: session.id } as never)).rejects.toThrow("Terminated employees cannot enroll in training");
    tx.employee.findUnique.mockResolvedValue(employee);
    tx.trainingEnrollment.findUnique.mockResolvedValue(enrollmentRow);
    await expect(service.enroll(selfUser, { sessionId: session.id } as never)).rejects.toThrow("Employee is already enrolled in this training session");
  });

  it("issues certificates on completion and rejects finalized enrollments", async () => {
    const { service, tx, audit, outbox, sequences } = makeHarness();
    const certificate = { id: "cert-1", tenantId, enrollmentId: enrollmentRow.id, number: "CERT-00001", issuedAt: new Date() };
    tx.trainingEnrollment.findUnique.mockResolvedValue(enrollmentRow);
    tx.trainingCertificate.create.mockResolvedValue(certificate);
    const completed = { ...enrollmentRow, status: "COMPLETED", score: new Prisma.Decimal("95.00"), certificateId: certificate.id };
    tx.trainingEnrollment.update.mockResolvedValue(completed);
    withEnrichedEnrollment(tx, completed);
    tx.trainingCertificate.findMany.mockResolvedValue([certificate]);

    const result = await service.completeEnrollment(manager, enrollmentRow.id, { status: "COMPLETED", score: 95 } as never);
    expect(sequences.next).toHaveBeenCalledWith(tx, tenantId, "training_certificate", "CERT-", 5);
    expect(tx.trainingEnrollment.update).toHaveBeenCalledWith({
      where: { id: enrollmentRow.id },
      data: { status: "COMPLETED", score: 95, completedAt: expect.any(Date), certificateId: certificate.id },
    });
    expect(outbox.emit).toHaveBeenCalledWith(tx, expect.objectContaining({ eventType: "training.completed", aggregateId: enrollmentRow.id }));
    expect(audit.record).toHaveBeenCalledWith(tx, expect.objectContaining({ action: "training.completed" }));
    expect(result.certificate).toEqual(certificate);
    expect(result.enrollment).toEqual(expect.objectContaining({ score: "95.00", certificate }));
    expect(tx.trainingCertificate.create).toHaveBeenCalledTimes(1);

    tx.trainingEnrollment.findUnique.mockResolvedValue(completed);
    await expect(service.completeEnrollment(manager, enrollmentRow.id, { status: "COMPLETED" } as never)).rejects.toThrow(
      "Training enrollment is already finalized",
    );
  });

  it("scopes enrollment and certificate listings for non-managers", async () => {
    const { service, tx, access } = makeHarness();
    withEnrichedEnrollment(tx, enrollmentRow);
    tx.trainingEnrollment.findMany.mockResolvedValue([enrollmentRow]);
    tx.trainingEnrollment.count.mockResolvedValue(1);

    const enrollments = await service.listEnrollments(selfUser, {} as never);
    expect(tx.trainingEnrollment.findMany).toHaveBeenCalledWith({
      where: { tenantId, employeeId: { in: [employeeId] } },
      orderBy: { createdAt: "desc" },
      skip: 0,
      take: 20,
    });
    expect(enrollments.data).toHaveLength(1);

    tx.trainingCertificate.findMany.mockClear();
    const certificates = await service.listCertificates(selfUser, { employeeId: "emp-2" } as never);
    expect(certificates.data).toEqual([]);
    expect(tx.trainingCertificate.findMany).not.toHaveBeenCalled();

    access.visibleEmployeeIds.mockResolvedValue(["emp-2"]);
    tx.employee.findMany.mockResolvedValue([{ id: "emp-2" }]);
    await service.listEnrollments(manager, { search: "alex", employeeId: "emp-2" } as never);
    expect(access.visibleEmployeeIds).toHaveBeenCalledWith(tx, manager);
  });

  it("enforces enrollment and certificate visibility", async () => {
    const { service, tx, access } = makeHarness();
    tx.trainingEnrollment.findUnique.mockResolvedValue(enrollmentRow);
    withEnrichedEnrollment(tx, enrollmentRow);

    await expect(service.getEnrollment(selfUser, enrollmentRow.id)).resolves.toEqual(expect.objectContaining({ id: enrollmentRow.id }));
    tx.trainingEnrollment.findUnique.mockResolvedValue({ ...enrollmentRow, employeeId: "emp-2" });
    await expect(service.getEnrollment(selfUser, enrollmentRow.id)).rejects.toThrow("You can only view your own training enrollments");

    const certificate = { id: "cert-1", tenantId, enrollmentId: enrollmentRow.id, number: "CERT-00001" };
    tx.trainingCertificate.findUnique.mockResolvedValue(certificate);
    tx.trainingEnrollment.findUnique.mockResolvedValue({ ...enrollmentRow, employeeId: "emp-2" });
    await expect(service.getCertificate(selfUser, certificate.id)).rejects.toThrow("You can only view your own training certificates");

    tx.trainingEnrollment.findUnique.mockResolvedValue(enrollmentRow);
    tx.trainingEnrollment.findMany.mockResolvedValue([enrollmentRow]);
    tx.trainingCertificate.findMany.mockResolvedValue([certificate]);
    await expect(service.getCertificate(manager, certificate.id)).resolves.toEqual(
      expect.objectContaining({ id: certificate.id, enrollment: expect.objectContaining({ id: enrollmentRow.id }) }),
    );
    expect(access.assertVisible).toHaveBeenCalledWith(tx, manager, enrollmentRow.employeeId);
  });
});
