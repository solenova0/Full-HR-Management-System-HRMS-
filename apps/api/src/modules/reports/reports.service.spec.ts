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
