import { renderPayslipPdf } from "./payslip-pdf";

const base = {
  tenantName: "Acme Ltd",
  payslipNumber: "PS-202612-0001",
  currency: "usd",
  periodStart: new Date("2026-12-01T00:00:00.000Z"),
  periodEnd: new Date("2026-12-31T00:00:00.000Z"),
  payDate: new Date("2026-12-31T00:00:00.000Z"),
  issuedAt: new Date("2026-12-31T17:00:00.000Z"),
  grossPay: "5869.57",
  totalDeductions: "880.44",
  netPay: "4989.13",
  employee: {
    employeeNumber: "EMP-0001",
    firstName: "Alex",
    lastName: "Diaz",
    email: "alex@example.com",
  },
  run: { name: "December 2026" },
  snapshot: {
    lines: [
      {
        description: "Basic salary",
        type: "EARNING",
        calculationType: "FIXED",
        quantity: null,
        rate: null,
        amount: "5000.00",
      },
      {
        description: "Income tax",
        type: "DEDUCTION",
        calculationType: "PERCENTAGE",
        quantity: "1",
        rate: "10",
        amount: "500.00",
      },
    ],
    adjustments: [
      {
        description: "Final leave payout",
        kind: "ADDITION",
        amount: "120.50",
        reason: "Unused annual leave",
      },
    ],
  },
};

describe("renderPayslipPdf", () => {
  it("renders employee, company, totals, lines and adjustments", () => {
    const pdf = renderPayslipPdf(base).toString("latin1");
    expect(pdf.startsWith("%PDF-1.4")).toBe(true);
    expect(pdf).toContain("Acme Ltd - PS-202612-0001");
    expect(pdf).toContain("Alex Diaz");
    expect(pdf).toContain("EMP-0001");
    expect(pdf).toContain("2026-12-01 to 2026-12-31");
    expect(pdf).toContain("USD 5869.57");
    expect(pdf).toContain("USD 4989.13");
    expect(pdf).toContain("Basic salary");
    expect(pdf).toContain("Income tax");
    expect(pdf).toContain("Final leave payout");
    expect(pdf).toContain("Unused annual leave");
  });

  it("falls back to snapshot employee data when employee is missing", () => {
    const pdf = renderPayslipPdf({
      ...base,
      employee: null,
      snapshot: {
        employee: { employeeNumber: "EMP-0099", firstName: "Sam", lastName: "Lee" },
        lines: [],
      },
    }).toString("latin1");
    expect(pdf).toContain("Sam Lee");
    expect(pdf).toContain("EMP-0099");
    expect(pdf).toContain("No pay lines recorded.");
  });

  it("handles malformed snapshots without throwing", () => {
    const pdf = renderPayslipPdf({ ...base, snapshot: "not-an-object" }).toString("latin1");
    expect(pdf).toContain("Payslip");
    expect(pdf).toContain("No pay lines recorded.");
  });
});
