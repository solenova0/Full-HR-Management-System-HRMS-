import { Prisma } from "@prisma/client";
import type { AuthUser } from "../../common/decorators";
import { RecruitmentService } from "./recruitment.service";

const tenantId = "22222222-2222-4222-8222-222222222222";

const manager: AuthUser = {
  userId: "user-manager",
  tenantId,
  membershipId: "membership-manager",
  sessionId: "session-manager",
  email: "manager@example.com",
  firstName: "Morgan",
  lastName: "Lee",
  roles: [{ id: "role-1", slug: "hr-admin", name: "HR Admin", dataScope: "TENANT" }],
  permissions: ["recruitment:manage"],
  dataScope: "TENANT",
  employeeId: "emp-mgr",
};

const requisition = {
  id: "req-1",
  tenantId,
  title: "Backend Engineer",
  departmentId: "dept-1",
  positionId: "pos-1",
  locationId: "loc-1",
  hiringManagerEmployeeId: "emp-mgr",
  employmentType: "FULL_TIME",
  openings: 1,
  description: "Build reliable APIs",
  requirements: "TypeScript and NestJS",
  salaryMin: new Prisma.Decimal("80000.00"),
  salaryMax: new Prisma.Decimal("100000.00"),
  currency: "USD",
  status: "OPEN",
  closesAt: new Date("2027-02-28T00:00:00.000Z"),
  createdByUserId: manager.userId,
  createdAt: new Date("2027-01-01T08:00:00.000Z"),
};

const candidate = {
  id: "candidate-1",
  tenantId,
  firstName: "Alex",
  lastName: "Kim",
  email: "alex@example.com",
  phone: "+15550001",
  createdAt: new Date("2027-01-01T09:00:00.000Z"),
};

const application = {
  id: "app-1",
  tenantId,
  candidateId: candidate.id,
  requisitionId: requisition.id,
  stage: "APPLIED",
  status: "ACTIVE",
  notes: null,
  appliedAt: new Date("2027-01-02T09:00:00.000Z"),
};

const interview = {
  id: "interview-1",
  tenantId,
  applicationId: application.id,
  interviewerEmployeeId: "emp-2",
  scheduledAt: new Date("2027-01-05T10:00:00.000Z"),
  durationMinutes: 45,
  mode: "VIDEO",
  notes: null,
  status: "SCHEDULED",
  score: null,
  recommendation: null,
  feedback: null,
};

const offer = {
  id: "offer-1",
  tenantId,
  applicationId: application.id,
  positionId: "pos-1",
  departmentId: "dept-1",
  baseSalary: new Prisma.Decimal("95000.00"),
  currency: "USD",
  startDate: new Date("2027-02-01T00:00:00.000Z"),
  expiresAt: new Date("2027-01-15T00:00:00.000Z"),
  status: "DRAFT",
  notes: null,
  decidedAt: null,
  createdByUserId: manager.userId,
  createdAt: new Date("2027-01-02T09:00:00.000Z"),
};

function makeHarness() {
  const tx = {
    department: { findUnique: jest.fn().mockResolvedValue(null), findMany: jest.fn().mockResolvedValue([]) },
    position: { findUnique: jest.fn().mockResolvedValue(null), findMany: jest.fn().mockResolvedValue([]) },
    location: { findUnique: jest.fn().mockResolvedValue(null), findMany: jest.fn().mockResolvedValue([]) },
    employee: {
      findUnique: jest.fn().mockResolvedValue(null),
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn(),
    },
    jobRequisition: {
      findUnique: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    candidate: {
      findUnique: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    application: {
      findUnique: jest.fn().mockResolvedValue(null),
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn(),
      update: jest.fn(),
    },
    interview: { findUnique: jest.fn().mockResolvedValue(null), findMany: jest.fn().mockResolvedValue([]), create: jest.fn(), update: jest.fn() },
    offer: {
      findUnique: jest.fn().mockResolvedValue(null),
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn(),
      update: jest.fn(),
    },
    workSchedule: { findUnique: jest.fn().mockResolvedValue(null), findFirst: jest.fn().mockResolvedValue(null) },
    employmentHistory: { create: jest.fn() },
  };
  const tenantPrisma = { run: jest.fn((_tenantId: string, callback: (client: typeof tx) => unknown) => callback(tx)) };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const sequences = { next: jest.fn().mockResolvedValue("EMP-0001") };
  const outbox = { emit: jest.fn().mockResolvedValue(undefined) };
  const planLimits = { assertCanAddEmployee: jest.fn().mockResolvedValue(undefined) };
  const onboarding = { autoCreateInstance: jest.fn().mockResolvedValue({ id: "onboarding-1" }) };
  const service = new RecruitmentService(
    tenantPrisma as never,
    audit as never,
    sequences as never,
    outbox as never,
    planLimits as never,
    onboarding as never,
  );
  return { service, tx, audit, sequences, outbox, planLimits, onboarding };
}

function enrichApplicationMocks(tx: ReturnType<typeof makeHarness>["tx"]) {
  tx.candidate.findMany.mockResolvedValue([candidate]);
  tx.jobRequisition.findMany.mockResolvedValue([requisition]);
  tx.interview.findMany.mockResolvedValue([]);
  tx.offer.findMany.mockResolvedValue([]);
}

function enrichOfferMocks(tx: ReturnType<typeof makeHarness>["tx"]) {
  tx.application.findMany.mockResolvedValue([application]);
  tx.position.findMany.mockResolvedValue([{ id: "pos-1", tenantId, title: "Engineer" }]);
  tx.department.findMany.mockResolvedValue([{ id: "dept-1", tenantId, name: "Engineering" }]);
  tx.candidate.findMany.mockResolvedValue([candidate]);
  tx.jobRequisition.findMany.mockResolvedValue([requisition]);
}

describe("RecruitmentService", () => {
  it("lists requisitions with salary formatting and application counts", async () => {
    const { service, tx } = makeHarness();
    tx.jobRequisition.findMany.mockResolvedValue([requisition]);
    tx.jobRequisition.count.mockResolvedValue(1);
    tx.department.findMany.mockResolvedValue([{ id: "dept-1", name: "Engineering", tenantId }]);
    tx.position.findMany.mockResolvedValue([{ id: "pos-1", title: "Engineer", tenantId }]);
    tx.location.findMany.mockResolvedValue([{ id: "loc-1", name: "HQ", tenantId }]);
    tx.employee.findMany.mockResolvedValue([{ id: "emp-mgr", firstName: "Morgan", lastName: "Lee", employeeNumber: "EMP-0001" }]);
    tx.application.findMany.mockResolvedValue([
      { requisitionId: requisition.id, stage: "HIRED", status: "HIRED" },
      { requisitionId: requisition.id, stage: "INTERVIEW", status: "ACTIVE" },
    ]);

    const result = await service.listRequisitions(manager, { status: "OPEN", search: "backend" } as never);
    expect(result.meta).toEqual({ page: 1, pageSize: 20, total: 1, totalPages: 1 });
    expect(result.data[0]).toEqual(
      expect.objectContaining({
        id: requisition.id,
        salaryMin: "80000.00",
        salaryMax: "100000.00",
        applicationCount: 2,
        hiredCount: 1,
        department: expect.objectContaining({ name: "Engineering" }),
        position: expect.objectContaining({ title: "Engineer" }),
        location: expect.objectContaining({ name: "HQ" }),
        hiringManager: expect.objectContaining({ firstName: "Morgan" }),
      }),
    );
    expect(tx.jobRequisition.findMany).toHaveBeenCalledWith({
      where: {
        tenantId,
        status: "OPEN",
        OR: [
          { title: { contains: "backend", mode: "insensitive" } },
          { description: { contains: "backend", mode: "insensitive" } },
        ],
      },
      orderBy: { createdAt: "desc" },
      skip: 0,
      take: 20,
    });
  });

  it("validates requisition references and salary ranges before creating", async () => {
    const { service, tx, audit } = makeHarness();
    tx.department.findUnique.mockResolvedValue({ id: "dept-1", tenantId: "other-tenant" });
    await expect(service.createRequisition(manager, { departmentId: "dept-1" } as never)).rejects.toThrow("Department not found");

    tx.department.findUnique.mockResolvedValue(null);
    await expect(service.createRequisition(manager, { salaryMin: "200000", salaryMax: "100000" } as never)).rejects.toThrow(
      "salaryMin cannot exceed salaryMax",
    );
    await expect(service.createRequisition(manager, { salaryMin: "-1" } as never)).rejects.toThrow("Salary values cannot be negative");

    tx.jobRequisition.create.mockResolvedValue(requisition);
    const created = await service.createRequisition(manager, {
      title: requisition.title,
      employmentType: "FULL_TIME",
      openings: 1,
      description: requisition.description,
      requirements: requisition.requirements,
      salaryMin: "80000",
      salaryMax: "100000",
      currency: "usd",
      status: "OPEN",
      closesAt: "2027-02-28",
    } as never);
    expect(tx.jobRequisition.create).toHaveBeenCalledWith({
      data: {
        tenantId,
        title: requisition.title,
        departmentId: null,
        positionId: null,
        locationId: null,
        hiringManagerEmployeeId: null,
        employmentType: "FULL_TIME",
        openings: 1,
        description: requisition.description,
        requirements: requisition.requirements,
        salaryMin: "80000",
        salaryMax: "100000",
        currency: "USD",
        status: "OPEN",
        closesAt: new Date("2027-02-28T00:00:00.000Z"),
        createdByUserId: manager.userId,
      },
    });
    expect(audit.record).toHaveBeenCalledWith(tx, expect.objectContaining({ action: "requisition.created" }));
    expect(created).toEqual(expect.objectContaining({ salaryMin: "80000.00", salaryMax: "100000.00", applicationCount: 0 }));
  });

  it("updates requisitions and blocks deleting those with applications", async () => {
    const { service, tx, audit } = makeHarness();
    tx.jobRequisition.findUnique.mockResolvedValue(requisition);
    await expect(service.updateRequisition(manager, requisition.id, { salaryMin: "120000" } as never)).rejects.toThrow(
      "salaryMin cannot exceed salaryMax",
    );

    tx.jobRequisition.update.mockResolvedValue({ ...requisition, title: "Senior Backend Engineer", currency: "EUR" });
    const updated = await service.updateRequisition(manager, requisition.id, { title: "Senior Backend Engineer", currency: "eur" } as never);
    expect(tx.jobRequisition.update).toHaveBeenCalledWith({
      where: { id: requisition.id },
      data: { title: "Senior Backend Engineer", currency: "EUR" },
    });
    expect(updated).toEqual(expect.objectContaining({ title: "Senior Backend Engineer", currency: "EUR" }));
    expect(audit.record).toHaveBeenCalledWith(tx, expect.objectContaining({ action: "requisition.updated" }));

    tx.jobRequisition.findUnique.mockResolvedValue(requisition);
    tx.application.count.mockResolvedValue(1);
    await expect(service.deleteRequisition(manager, requisition.id)).rejects.toThrow("Requisition has applications and cannot be deleted");
    tx.application.count.mockResolvedValue(0);
    tx.jobRequisition.delete.mockResolvedValue(requisition);
    await expect(service.deleteRequisition(manager, requisition.id)).resolves.toEqual({ deleted: true });
    expect(audit.record).toHaveBeenCalledWith(tx, expect.objectContaining({ action: "requisition.deleted" }));
  });

  it("creates applications only for open requisitions without duplicates", async () => {
    const { service, tx, audit } = makeHarness();
    tx.candidate.findUnique.mockResolvedValue(candidate);
    tx.jobRequisition.findUnique.mockResolvedValue({ ...requisition, status: "CLOSED" });
    await expect(service.createApplication(manager, { candidateId: candidate.id, requisitionId: requisition.id } as never)).rejects.toThrow(
      "Job requisition is not open",
    );

    tx.jobRequisition.findUnique.mockResolvedValue(requisition);
    tx.application.findUnique.mockResolvedValue(application);
    await expect(service.createApplication(manager, { candidateId: candidate.id, requisitionId: requisition.id } as never)).rejects.toThrow(
      "Candidate has already applied to this requisition",
    );

    tx.application.findUnique.mockResolvedValue(null);
    tx.application.create.mockResolvedValue(application);
    enrichApplicationMocks(tx);
    const created = await service.createApplication(manager, {
      candidateId: candidate.id,
      requisitionId: requisition.id,
      notes: "Referral",
    } as never);
    expect(tx.application.create).toHaveBeenCalledWith({
      data: {
        tenantId,
        candidateId: candidate.id,
        requisitionId: requisition.id,
        stage: "APPLIED",
        status: "ACTIVE",
        notes: "Referral",
      },
    });
    expect(audit.record).toHaveBeenCalledWith(tx, expect.objectContaining({ action: "application.created" }));
    expect(created).toEqual(expect.objectContaining({ id: application.id, candidate, requisition }));
  });

  it("moves application stages while preserving hire invariants", async () => {
    const { service, tx, audit } = makeHarness();
    tx.application.findUnique.mockResolvedValue({ ...application, stage: "HIRED", status: "HIRED" });
    await expect(service.updateApplicationStage(manager, application.id, { stage: "INTERVIEW" } as never)).rejects.toThrow(
      "Hired applications cannot be moved",
    );

    tx.application.findUnique.mockResolvedValue(application);
    await expect(service.updateApplicationStage(manager, application.id, { stage: "HIRED" } as never)).rejects.toThrow(
      "Hire candidates through an accepted offer using the hire endpoint",
    );

    const rejected = { ...application, stage: "REJECTED", status: "REJECTED", notes: "Not a fit" };
    tx.application.update.mockResolvedValue(rejected);
    enrichApplicationMocks(tx);
    const result = await service.updateApplicationStage(manager, application.id, { stage: "REJECTED", notes: "Not a fit" } as never);
    expect(tx.application.update).toHaveBeenCalledWith({
      where: { id: application.id },
      data: { stage: "REJECTED", status: "REJECTED", notes: "Not a fit" },
    });
    expect(audit.record).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        action: "application.stage_changed",
        before: { stage: "APPLIED", status: "ACTIVE" },
        after: { stage: "REJECTED", status: "REJECTED" },
      }),
    );
    expect(result).toEqual(expect.objectContaining({ stage: "REJECTED", status: "REJECTED" }));

    tx.application.findUnique.mockResolvedValue(application);
    tx.application.update.mockResolvedValue({ ...application, stage: "WITHDRAWN", status: "WITHDRAWN" });
    await service.updateApplicationStage(manager, application.id, { stage: "WITHDRAWN" } as never);
    expect(tx.application.update).toHaveBeenLastCalledWith({
      where: { id: application.id },
      data: { stage: "WITHDRAWN", status: "WITHDRAWN" },
    });
  });

  it("schedules interviews with conflict detection and advances applied applications", async () => {
    const { service, tx, audit } = makeHarness();
    tx.application.findUnique.mockResolvedValue(application);
    tx.employee.findUnique.mockResolvedValue({ id: "emp-2", tenantId, deletedAt: null });
    tx.interview.findMany.mockResolvedValue([
      {
        scheduledAt: new Date("2027-01-05T10:30:00.000Z"),
        durationMinutes: 30,
      },
    ]);
    await expect(
      service.createInterview(manager, {
        applicationId: application.id,
        interviewerEmployeeId: "emp-2",
        scheduledAt: "2027-01-05T10:00:00.000Z",
        durationMinutes: 45,
        mode: "VIDEO",
      } as never),
    ).rejects.toThrow("Interviewer already has an overlapping scheduled interview");

    tx.interview.findMany.mockResolvedValue([]);
    tx.interview.create.mockResolvedValue(interview);
    tx.application.update.mockResolvedValue({ ...application, stage: "INTERVIEW" });
    const created = await service.createInterview(manager, {
      applicationId: application.id,
      interviewerEmployeeId: "emp-2",
      scheduledAt: "2027-01-05T10:00:00.000Z",
      durationMinutes: 45,
      mode: "VIDEO",
    } as never);
    expect(tx.interview.create).toHaveBeenCalledWith({
      data: {
        tenantId,
        applicationId: application.id,
        interviewerEmployeeId: "emp-2",
        scheduledAt: new Date("2027-01-05T10:00:00.000Z"),
        durationMinutes: 45,
        mode: "VIDEO",
        notes: null,
        status: "SCHEDULED",
      },
    });
    expect(tx.application.update).toHaveBeenCalledWith({ where: { id: application.id }, data: { stage: "INTERVIEW" } });
    expect(audit.record).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ action: "application.stage_changed", metadata: { reason: "interview_scheduled" } }),
    );
    expect(audit.record).toHaveBeenCalledWith(tx, expect.objectContaining({ action: "interview.scheduled", entityId: interview.id }));
    expect(created).toEqual(interview);
  });

  it("records interview feedback and rejects cancelled interviews", async () => {
    const { service, tx, audit } = makeHarness();
    tx.interview.findUnique.mockResolvedValue({ ...interview, status: "CANCELLED" });
    await expect(
      service.submitInterviewFeedback(manager, interview.id, { score: 4, recommendation: "HIRE", feedback: "Strong" } as never),
    ).rejects.toThrow("Cancelled interviews cannot receive feedback");

    tx.interview.findUnique.mockResolvedValue(interview);
    const completed = { ...interview, status: "COMPLETED", score: 4, recommendation: "HIRE", feedback: "Strong" };
    tx.interview.update.mockResolvedValue(completed);
    const result = await service.submitInterviewFeedback(manager, interview.id, {
      score: 4,
      recommendation: "HIRE",
      feedback: "Strong",
    } as never);
    expect(tx.interview.update).toHaveBeenCalledWith({
      where: { id: interview.id },
      data: { status: "COMPLETED", score: 4, recommendation: "HIRE", feedback: "Strong" },
    });
    expect(audit.record).toHaveBeenCalledWith(tx, expect.objectContaining({ action: "interview.feedback_submitted", entityId: interview.id }));
    expect(result).toEqual(completed);
  });

  it("validates offers against active applications, salaries, and expiry dates", async () => {
    const { service, tx, audit } = makeHarness();
    tx.application.findUnique.mockResolvedValue(application);
    tx.jobRequisition.findUnique.mockResolvedValue(requisition);
    tx.offer.findFirst.mockResolvedValue({ ...offer, status: "SENT" });
    await expect(
      service.createOffer(manager, {
        applicationId: application.id,
        baseSalary: "95000",
        currency: "usd",
        startDate: "2027-02-01",
        expiresAt: "2027-12-31",
      } as never),
    ).rejects.toThrow("An active offer already exists for this application");

    tx.offer.findFirst.mockResolvedValue(null);
    tx.position.findUnique.mockResolvedValue({ id: "pos-1", tenantId });
    tx.department.findUnique.mockResolvedValue({ id: "dept-1", tenantId });
    await expect(
      service.createOffer(manager, {
        applicationId: application.id,
        baseSalary: "0",
        currency: "usd",
        startDate: "2027-02-01",
        expiresAt: "2027-12-31",
      } as never),
    ).rejects.toThrow("baseSalary must be greater than zero");
    await expect(
      service.createOffer(manager, {
        applicationId: application.id,
        baseSalary: "95000",
        currency: "usd",
        startDate: "2027-02-01",
        expiresAt: "2026-01-01",
      } as never),
    ).rejects.toThrow("expiresAt must be today or in the future");

    tx.offer.create.mockResolvedValue(offer);
    enrichOfferMocks(tx);
    const created = await service.createOffer(manager, {
      applicationId: application.id,
      baseSalary: "95000",
      currency: "usd",
      startDate: "2027-02-01",
      expiresAt: "2027-01-15",
    } as never);
    expect(tx.offer.create).toHaveBeenCalledWith({
      data: {
        tenantId,
        applicationId: application.id,
        positionId: "pos-1",
        departmentId: "dept-1",
        baseSalary: "95000",
        currency: "USD",
        startDate: new Date("2027-02-01T00:00:00.000Z"),
        expiresAt: new Date("2027-01-15T00:00:00.000Z"),
        status: "DRAFT",
        notes: null,
        createdByUserId: manager.userId,
      },
    });
    expect(audit.record).toHaveBeenCalledWith(tx, expect.objectContaining({ action: "offer.created" }));
    expect(created).toEqual(expect.objectContaining({ id: offer.id, baseSalary: "95000.00", application: expect.objectContaining({ id: application.id }) }));
  });

  it("sends offers and handles acceptance or decline decisions", async () => {
    const { service, tx, audit, outbox } = makeHarness();
    tx.offer.findUnique.mockResolvedValue({ ...offer, expiresAt: new Date("2026-01-01T00:00:00.000Z") });
    await expect(service.sendOffer(manager, offer.id)).rejects.toThrow("The offer expiry date has passed");

    tx.offer.findUnique.mockResolvedValue(offer);
    tx.application.findUnique.mockResolvedValue(application);
    const sentOffer = { ...offer, status: "SENT" };
    tx.offer.update.mockResolvedValue(sentOffer);
    enrichOfferMocks(tx);
    const sent = await service.sendOffer(manager, offer.id);
    expect(tx.offer.update).toHaveBeenCalledWith({ where: { id: offer.id }, data: { status: "SENT" } });
    expect(tx.application.update).toHaveBeenCalledWith({ where: { id: application.id }, data: { stage: "OFFER" } });
    expect(outbox.emit).toHaveBeenCalledWith(tx, {
      tenantId,
      aggregateType: "Offer",
      aggregateId: offer.id,
      eventType: "recruitment.offer_sent",
      payload: { offerId: offer.id, applicationId: application.id },
    });
    expect(audit.record).toHaveBeenCalledWith(tx, expect.objectContaining({ action: "offer.sent" }));
    expect(sent).toEqual(expect.objectContaining({ status: "SENT" }));

    tx.offer.findUnique.mockResolvedValue(sentOffer);
    tx.application.findUnique.mockResolvedValue(application);
    const accepted = { ...sentOffer, status: "ACCEPTED", decidedAt: new Date("2027-01-03T10:00:00.000Z") };
    tx.offer.update.mockResolvedValue(accepted);
    tx.application.update.mockClear();
    await service.decideOffer(manager, offer.id, { decision: "ACCEPTED", note: "Excited" } as never);
    expect(tx.offer.update).toHaveBeenCalledWith({
      where: { id: offer.id },
      data: { status: "ACCEPTED", decidedAt: expect.any(Date) },
    });
    expect(tx.application.update).toHaveBeenCalledWith({ where: { id: application.id }, data: { stage: "OFFER" } });
    expect(outbox.emit).toHaveBeenCalledWith(tx, {
      tenantId,
      aggregateType: "Offer",
      aggregateId: offer.id,
      eventType: "recruitment.offer_decided",
      payload: { offerId: offer.id, applicationId: application.id, decision: "ACCEPTED" },
    });

    tx.offer.findUnique.mockResolvedValue(sentOffer);
    tx.application.findUnique.mockResolvedValue(application);
    const declined = { ...sentOffer, status: "DECLINED", decidedAt: new Date("2027-01-04T10:00:00.000Z") };
    tx.offer.update.mockResolvedValue(declined);
    tx.application.update.mockClear();
    await service.decideOffer(manager, offer.id, { decision: "DECLINED" } as never);
    expect(tx.application.update).toHaveBeenCalledWith({
      where: { id: application.id },
      data: { stage: "REJECTED", status: "REJECTED" },
    });
    expect(outbox.emit).toHaveBeenLastCalledWith(
      tx,
      expect.objectContaining({ eventType: "recruitment.offer_decided", payload: expect.objectContaining({ decision: "DECLINED" }) }),
    );
  });

  it("hires accepted offers, closes filled requisitions, and starts onboarding", async () => {
    const { service, tx, audit, sequences, outbox, planLimits, onboarding } = makeHarness();
    tx.offer.findUnique.mockResolvedValue({ ...offer, status: "SENT" });
    await expect(service.hireOffer(manager, offer.id, {} as never)).rejects.toThrow("Only ACCEPTED offers can be hired");

    const acceptedOffer = { ...offer, status: "ACCEPTED" };
    const hiredApplication = { id: application.id, tenantId, candidateId: candidate.id, requisitionId: requisition.id };
    const employee = {
      id: "emp-new",
      tenantId,
      employeeNumber: "EMP-0001",
      firstName: candidate.firstName,
      lastName: candidate.lastName,
      email: candidate.email,
      departmentId: "dept-1",
      positionId: "pos-1",
      locationId: "loc-1",
      managerEmployeeId: "emp-mgr",
      status: "ACTIVE",
    };
    tx.offer.findUnique.mockResolvedValue(acceptedOffer);
    tx.application.findUnique.mockResolvedValue(hiredApplication);
    tx.candidate.findUnique.mockResolvedValue(candidate);
    tx.jobRequisition.findUnique.mockResolvedValue(requisition);
    tx.employee.findFirst.mockResolvedValue(null);
    tx.workSchedule.findFirst.mockResolvedValue({ id: "schedule-default" });
    tx.employee.create.mockResolvedValue(employee);
    tx.employmentHistory.create.mockResolvedValue({});
    tx.application.update.mockResolvedValue({ ...application, stage: "HIRED", status: "HIRED" });
    tx.application.count.mockResolvedValue(1);
    tx.jobRequisition.update.mockResolvedValue({ ...requisition, status: "CLOSED" });
    enrichOfferMocks(tx);

    const result = await service.hireOffer(manager, offer.id, {} as never);

    expect(planLimits.assertCanAddEmployee).toHaveBeenCalledWith(tx, tenantId);
    expect(sequences.next).toHaveBeenCalledWith(tx, tenantId, "employee", "EMP-", 4);
    expect(tx.employee.create).toHaveBeenCalledWith({
      data: {
        tenantId,
        employeeNumber: "EMP-0001",
        firstName: candidate.firstName,
        lastName: candidate.lastName,
        email: candidate.email.toLowerCase(),
        phone: candidate.phone,
        departmentId: "dept-1",
        positionId: "pos-1",
        locationId: "loc-1",
        managerEmployeeId: "emp-mgr",
        workScheduleId: "schedule-default",
        employmentType: "FULL_TIME",
        hireDate: acceptedOffer.startDate,
        status: "ACTIVE",
      },
    });
    expect(tx.employmentHistory.create).toHaveBeenCalledWith({
      data: {
        tenantId,
        employeeId: employee.id,
        changeType: "HIRE",
        effectiveDate: acceptedOffer.startDate,
        after: expect.objectContaining({ offerId: offer.id, source: "candidate_hire", employeeNumber: "EMP-0001" }),
        note: `Hired from offer ${offer.id}`,
        createdByUserId: manager.userId,
      },
    });
    expect(tx.application.update).toHaveBeenCalledWith({ where: { id: application.id }, data: { stage: "HIRED", status: "HIRED" } });
    expect(tx.jobRequisition.update).toHaveBeenCalledWith({ where: { id: requisition.id }, data: { status: "CLOSED" } });
    expect(onboarding.autoCreateInstance).toHaveBeenCalledWith(tx, tenantId, employee, "recruitment.hire");
    expect(outbox.emit).toHaveBeenCalledWith(tx, {
      tenantId,
      aggregateType: "Employee",
      aggregateId: employee.id,
      eventType: "recruitment.hired",
      payload: {
        employeeId: employee.id,
        employeeNumber: "EMP-0001",
        offerId: offer.id,
        applicationId: application.id,
        requisitionId: requisition.id,
        onboardingId: "onboarding-1",
      },
    });
    expect(audit.record).toHaveBeenCalledWith(tx, expect.objectContaining({ action: "employee.hired", entityId: employee.id }));
    expect(result).toEqual({
      offer: acceptedOffer,
      application: expect.objectContaining({ stage: "HIRED", status: "HIRED" }),
      employee,
      onboarding: { id: "onboarding-1" },
    });
  });
});
