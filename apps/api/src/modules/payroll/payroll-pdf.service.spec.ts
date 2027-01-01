import type { AuthUser } from "../../common/decorators";
import { PayrollService } from "./payroll.service";

const user: AuthUser = {
  userId: "11111111-1111-4111-8111-111111111111",
  tenantId: "22222222-2222-4222-8222-222222222222",
  membershipId: "33333333-3333-4333-8333-333333333333",
  sessionId: "44444444-4444-4444-8444-444444444444",
  email: "employee@example.com",
  firstName: "Alex",
  lastName: "Diaz",
  roles: [{ id: "55555555-5555-4555-8555-555555555555", slug: "employee", name: "Employee", dataScope: "SELF" }],
  permissions: ["payroll:read_self"],
  dataScope: "SELF",
  employeeId: "66666666-6666-4666-8666-666666666666",
};

const payslip = {
  id: "77777777-7777-4777-8777-777777777777",
  tenantId: user.tenantId,
  payrollRunId: "88888888-8888-4888-8888-888888888888",
  runEmployeeId: "99999999-9999-4999-8999-999999999999",
  employeeId: user.employeeId,
  payslipNumber: "PS-202612-0001",
  periodStart: new Date("2026-12-01T00:00:00.000Z"),
  periodEnd: new Date("2026-12-31T00:00:00.000Z"),
  payDate: new Date("2026-12-31T00:00:00.000Z"),
  grossPay: "5869.57",
  totalDeductions: "880.44",
  netPay: "4989.13",
  currency: "USD",
  issuedAt: new Date("2026-12-31T17:00:00.000Z"),
  snapshot: {
    lines: [{ description: "Basic salary", type: "EARNING", amount: "5000.00" }],
  },
  employee: { id: user.employeeId, employeeNumber: "EMP-0001", firstName: "Alex", lastName: "Diaz", email: "alex@example.com" },
  run: { id: "88888888-8888-4888-8888-888888888888", name: "December 2026", status: "FINALIZED", finalizedAt: new Date() },
  status: "FINALIZED",
  finalizedAt: new Date(),
};

function makeService() {
  const tenant = { findUnique: jest.fn().mockResolvedValue({ name: "Acme Ltd" }) };
  const tenantPrisma = {
    run: jest.fn((_tenantId: string, callback: (client: { tenant: typeof tenant }) => unknown) => callback({ tenant })),
  };
  const service = new PayrollService(
    tenantPrisma as never,
    { record: jest.fn() } as never,
    { assertVisible: jest.fn() } as never,
    {} as never,
    {} as never,
  );
  return { service, tenantPrisma, tenant };
}

describe("PayrollService payslipPdf", () => {
  it("renders a scoped payslip PDF with tenant branding", async () => {
    const { service, tenantPrisma } = makeService();
    jest.spyOn(service, "getPayslip").mockResolvedValue(payslip as never);

    const result = await service.payslipPdf(user, payslip.id);

    expect(service.getPayslip).toHaveBeenCalledWith(user, payslip.id);
    expect(tenantPrisma.run).toHaveBeenCalledWith(user.tenantId, expect.any(Function));
    expect(result.fileName).toBe("payslip-PS-202612-0001.pdf");
    expect(result.contentType).toBe("application/pdf");
    const text = result.body.toString("latin1");
    expect(text.startsWith("%PDF-1.4")).toBe(true);
    expect(text).toContain("Acme Ltd - PS-202612-0001");
    expect(text).toContain("Alex Diaz");
    expect(text).toContain("USD 4989.13");
    expect(text).toContain("Basic salary");
  });

  it("falls back to a generic tenant name when the tenant row is missing", async () => {
    const { service, tenant } = makeService();
    tenant.findUnique.mockResolvedValue(null);
    jest.spyOn(service, "getPayslip").mockResolvedValue(payslip as never);

    const result = await service.payslipPdf(user, payslip.id);

    expect(result.body.toString("latin1")).toContain("HRMS - PS-202612-0001");
  });

  it("propagates scope errors from getPayslip", async () => {
    const { service } = makeService();
    jest.spyOn(service, "getPayslip").mockRejectedValue(new Error("EMPLOYEE_OUT_OF_SCOPE"));

    await expect(service.payslipPdf(user, payslip.id)).rejects.toThrow("EMPLOYEE_OUT_OF_SCOPE");
  });
});
