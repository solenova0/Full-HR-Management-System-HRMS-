import type { ReportQueryDto } from "../../common/dto";
import type { AuthUser } from "../../common/decorators";
import { ReportsService } from "./reports.service";

const user: AuthUser = {
  userId: "11111111-1111-4111-8111-111111111111",
  tenantId: "22222222-2222-4222-8222-222222222222",
  membershipId: "33333333-3333-4333-8333-333333333333",
  sessionId: "44444444-4444-4444-8444-444444444444",
  email: "admin@example.com",
  firstName: "Alex",
  lastName: "Diaz",
  roles: [{ id: "55555555-5555-4555-8555-555555555555", slug: "admin", name: "Admin", dataScope: "TENANT" }],
  permissions: ["report:read", "report:export"],
  dataScope: "TENANT",
  employeeId: null,
};

const query = (format: "json" | "csv" | "xlsx" | "pdf") =>
  ({ type: "HEADCOUNT", format }) as ReportQueryDto;

function makeService() {
  const tx = {
    employee: {
      findMany: jest.fn().mockResolvedValue([{ status: "ACTIVE", employmentType: "FULL_TIME", departmentId: "d1" }]),
    },
    department: { findMany: jest.fn().mockResolvedValue([{ id: "d1", name: "Engineering" }]) },
    offboardingInstance: { findMany: jest.fn().mockResolvedValue([]) },
    offboardingTask: { findMany: jest.fn().mockResolvedValue([]) },
    exitInterview: { findMany: jest.fn().mockResolvedValue([]) },
    reportExport: {
      create: jest.fn().mockResolvedValue({ id: "11111111-1111-4111-8111-111111111111" }),
      update: jest.fn().mockImplementation(async ({ data }) => ({ id: "11111111-1111-4111-8111-111111111111", ...data })),
      findUnique: jest.fn(),
    },
  };
  const tenantPrisma = {
    run: jest.fn((_tenantId: string, callback: (client: typeof tx) => unknown) => callback(tx)),
  };
  const storage = { put: jest.fn().mockResolvedValue(undefined), get: jest.fn() };
  const service = new ReportsService(
    tenantPrisma as never,
    { visibleEmployeeIds: jest.fn().mockResolvedValue(null) } as never,
    storage as never,
    { record: jest.fn().mockResolvedValue(undefined) } as never,
  );
  return { service, tx, tenantPrisma, storage };
}

describe("ReportsService report artifacts", () => {
  it("renders an XLSX artifact with workbook content type", async () => {
    const { service } = makeService();
    const artifact = await service.artifact(user, query("xlsx"));
    expect(artifact.contentType).toBe("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    expect(artifact.fileName).toMatch(/^headcount-\d{4}-\d{2}-\d{2}-to-\d{4}-\d{2}-\d{2}\.xlsx$/);
    const text = artifact.body.toString("latin1");
    expect(text.startsWith("PK")).toBe(true);
    expect(text).toContain("Engineering");
  });

  it("renders a PDF artifact with PDF content type", async () => {
    const { service } = makeService();
    const artifact = await service.artifact(user, query("pdf"));
    expect(artifact.contentType).toBe("application/pdf");
    expect(artifact.fileName).toMatch(/\.pdf$/);
    const text = artifact.body.toString("latin1");
    expect(text.startsWith("%PDF-1.4")).toBe(true);
    expect(text).toContain("Engineering");
    expect(text).toContain("Headcount");
  });

  it("stores XLSX and PDF exports using the matching content type", async () => {
    const { service, tx, storage } = makeService();
    await service.createExport(user, query("pdf"));
    expect(tx.reportExport.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ format: "pdf" }) }),
    );
    expect(storage.put).toHaveBeenCalledWith(
      `reports/${user.tenantId}/11111111-1111-4111-8111-111111111111.pdf`,
      expect.any(Buffer),
      "application/pdf",
    );
    expect(tx.reportExport.update).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: "COMPLETED", fileName: expect.stringMatching(/\.pdf$/) }),
      }),
    );
  });

  it("serves completed PDF exports with the stored file metadata", async () => {
    const { service, storage } = makeService();
    jest.spyOn(service, "getExport").mockResolvedValue({
      id: "11111111-1111-4111-8111-111111111111",
      status: "COMPLETED",
      storageKey: "reports/tenant/report.pdf",
      fileName: "headcount-report.pdf",
      format: "pdf",
    } as never);
    storage.get.mockResolvedValue({
      async *[Symbol.asyncIterator]() {
        yield Buffer.from("%PDF-1.4 test");
      },
    });
    const file = await service.downloadExport(user, "11111111-1111-4111-8111-111111111111");
    expect(file.contentType).toBe("application/pdf");
    expect(file.fileName).toBe("headcount-report.pdf");
    expect(file.body.toString("latin1")).toContain("%PDF-1.4");
  });
});

describe("ReportsService offboarding report", () => {
  it("summarizes offboarding status, task progress and exit interviews", async () => {
    const { service, tx } = makeService();
    tx.employee.findMany.mockResolvedValue([
      { id: "emp-1", employeeNumber: "E-001", firstName: "Alex", lastName: "Diaz" },
      { id: "emp-2", employeeNumber: "E-002", firstName: "Sam", lastName: "Lee" },
    ]);
    tx.offboardingInstance.findMany.mockResolvedValue([
      {
        id: "off-1",
        employeeId: "emp-1",
        lastWorkingDate: new Date("2026-03-15T00:00:00.000Z"),
        reason: "RESIGNATION",
        status: "IN_PROGRESS",
        completedAt: null,
      },
      {
        id: "off-2",
        employeeId: "emp-2",
        lastWorkingDate: new Date("2026-03-31T00:00:00.000Z"),
        reason: "END_OF_CONTRACT",
        status: "COMPLETED",
        completedAt: new Date("2026-03-31T12:00:00.000Z"),
      },
    ]);
    tx.offboardingTask.findMany.mockResolvedValue([
      { offboardingId: "off-1", status: "COMPLETED" },
      { offboardingId: "off-1", status: "COMPLETED" },
      { offboardingId: "off-1", status: "PENDING" },
      { offboardingId: "off-2", status: "COMPLETED" },
    ]);
    tx.exitInterview.findMany.mockResolvedValue([
      { offboardingId: "off-1", rehireEligible: true },
    ]);

    const report = await service.run(user, {
      type: "OFFBOARDING",
      format: "json",
      from: "2026-01-01",
      to: "2026-03-31",
    } as ReportQueryDto);

    expect(report.summary).toMatchObject({
      total: 2,
      completed: 1,
      inProgress: 1,
      pending: 0,
      cancelled: 0,
      totalTasks: 4,
      completedTasks: 3,
      exitInterviewsRecorded: 1,
      byStatus: { IN_PROGRESS: 1, COMPLETED: 1 },
    });
    expect(report.rows[0]).toMatchObject({
      offboardingId: "off-1",
      employeeName: "Alex Diaz",
      lastWorkingDate: "2026-03-15",
      status: "IN_PROGRESS",
      totalTasks: 3,
      completedTasks: 2,
      progressPercent: 67,
      exitInterviewRecorded: true,
      rehireEligible: true,
    });
    expect(report.rows[1]).toMatchObject({
      offboardingId: "off-2",
      status: "COMPLETED",
      progressPercent: 100,
      exitInterviewRecorded: false,
      rehireEligible: null,
    });
  });

  it("respects the visible employee scope", async () => {
    const { service, tx, tenantPrisma } = makeService();
    tx.employee.findMany.mockResolvedValue([]);
    const originalRun = tenantPrisma.run.getMockImplementation();
    tenantPrisma.run.mockImplementation((tenantId: string, callback: (client: typeof tx) => unknown) => originalRun!(tenantId, callback));
    (service as unknown as { access: { visibleEmployeeIds: jest.Mock } }).access.visibleEmployeeIds.mockResolvedValue(["emp-1"]);
    await service.run(user, {
      type: "OFFBOARDING",
      format: "json",
      from: "2026-01-01",
      to: "2026-03-31",
    } as ReportQueryDto);
    expect(tx.offboardingInstance.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ employeeId: { in: ["emp-1"] } }),
      }),
    );
  });
});
