import { Prisma } from "@prisma/client";
import {
  calculateEmployeePay,
  calculateProgressiveTax,
  defaultPayrollRules,
  type PayrollEmployeeCalculationInput,
  type PayrollRulesSnapshot,
} from "./payroll.calculator";

function money(value: number): string {
  return new Prisma.Decimal(value).toFixed(2);
}

function baseInput(overrides: Partial<PayrollEmployeeCalculationInput> = {}): PayrollEmployeeCalculationInput {
  return {
    employeeId: "emp-1",
    baseSalary: "4000",
    currency: "USD",
    components: [],
    adjustments: [],
    inputs: {
      totalWorkingDays: 20,
      activeWorkingDays: 20,
      unpaidLeaveDays: 0,
      payableDays: 20,
      overtimeMinutes: 0,
      standardHours: 160,
    },
    ...overrides,
  };
}

function rules(overrides: Partial<PayrollRulesSnapshot> = {}): PayrollRulesSnapshot {
  return { ...defaultPayrollRules(), ...overrides };
}

describe("payroll calculator", () => {
  it("returns valid default rules", () => {
    const defaults = defaultPayrollRules();
    expect(defaults.currency).toBe("USD");
    expect(defaults.rounding).toEqual({ scale: 2, mode: "HALF_UP" });
    expect(defaults.taxPolicy.mode).toBe("NONE");
    expect(defaults.pensionPolicy.enabled).toBe(false);
  });

  it("calculates progressive tax across brackets", () => {
    const tax = calculateProgressiveTax(new Prisma.Decimal(75_000), [
      { upTo: "20000", ratePercent: "0" },
      { upTo: "50000", ratePercent: "10" },
      { upTo: null, ratePercent: "20" },
    ]);
    expect(money(tax.toNumber())).toBe("8000.00");
    expect(money(calculateProgressiveTax(new Prisma.Decimal(0), [{ upTo: null, ratePercent: "20" }]).toNumber())).toBe("0.00");
  });

  it("pays full salary with no deductions under default rules", () => {
    const result = calculateEmployeePay(baseInput(), rules());
    expect(result.baseSalaryProrated).toBe("4000.00");
    expect(result.grossPay).toBe("4000.00");
    expect(result.totalDeductions).toBe("0.00");
    expect(result.netPay).toBe("4000.00");
    expect(result.employerCost).toBe("4000.00");
    expect(result.prorationFactor).toBe("1.000000");
    expect(result.lines).toHaveLength(1);
    expect(result.lines[0]).toMatchObject({ description: "Base Salary", type: "EARNING", amount: "4000.00" });
  });

  it("prorates base salary and adds overtime", () => {
    const result = calculateEmployeePay(
      baseInput({
        inputs: {
          totalWorkingDays: 20,
          activeWorkingDays: 15,
          unpaidLeaveDays: 5,
          payableDays: 15,
          overtimeMinutes: 480,
          standardHours: 160,
        },
      }),
      rules(),
    );
    expect(result.baseSalaryProrated).toBe("3000.00");
    expect(result.prorationFactor).toBe("0.750000");
    expect(result.grossPay).toBe("3300.00");
    expect(result.netPay).toBe("3300.00");
    const overtime = result.lines.find((line) => line.description === "Overtime");
    expect(overtime).toMatchObject({ quantity: "8.0000", rate: "37.5000", amount: "300.00" });
  });

  it("applies percentage, fixed and employer components plus adjustments", () => {
    const result = calculateEmployeePay(
      baseInput({
        components: [
          {
            componentId: "c1",
            code: "BONUS",
            name: "Performance Bonus",
            type: "EARNING",
            calculationType: "PERCENTAGE",
            amount: "0",
            percentage: "10",
            taxable: true,
            pensionable: true,
            sortOrder: 10,
          },
          {
            componentId: "c2",
            code: "LOAN",
            name: "Loan Repayment",
            type: "DEDUCTION",
            calculationType: "FIXED",
            amount: "100",
            percentage: "0",
            taxable: false,
            pensionable: false,
            sortOrder: 20,
          },
          {
            componentId: "c3",
            code: "INS",
            name: "Health Insurance",
            type: "EMPLOYER_CONTRIBUTION",
            calculationType: "FIXED",
            amount: "250",
            percentage: "0",
            taxable: false,
            pensionable: false,
            sortOrder: 30,
          },
        ],
        adjustments: [
          {
            adjustmentId: "a1",
            componentId: null,
            description: "Travel Reimbursement",
            kind: "ADDITION",
            amount: "200",
            taxable: true,
          },
          {
            adjustmentId: "a2",
            componentId: null,
            description: "Salary Advance",
            kind: "DEDUCTION",
            amount: "50",
          },
        ],
      }),
      rules(),
    );
    expect(result.grossPay).toBe("4600.00");
    expect(result.totalDeductions).toBe("150.00");
    expect(result.netPay).toBe("4450.00");
    expect(result.employerCost).toBe("4850.00");
    expect(result.lines.filter((line) => line.type === "EMPLOYER_CONTRIBUTION")).toHaveLength(1);
  });

  it("applies progressive tax, standard deduction and capped pension", () => {
    const result = calculateEmployeePay(
      baseInput({ baseSalary: "6000" }),
      rules({
        proration: { enabled: false, hoursPerDay: 8 },
        taxPolicy: {
          mode: "PROGRESSIVE",
          ratePercent: "0",
          standardDeduction: "1000",
          brackets: [
            { upTo: "3000", ratePercent: "10" },
            { upTo: null, ratePercent: "20" },
          ],
        },
        pensionPolicy: {
          enabled: true,
          employeeRatePercent: "5",
          employerRatePercent: "5",
          capBase: "5000",
        },
      }),
    );
    expect(result.taxableIncome).toBe("5000.00");
    expect(result.taxAmount).toBe("700.00");
    expect(result.pensionEmployee).toBe("250.00");
    expect(result.pensionEmployer).toBe("250.00");
    expect(result.grossPay).toBe("6000.00");
    expect(result.totalDeductions).toBe("950.00");
    expect(result.netPay).toBe("5050.00");
    expect(result.employerCost).toBe("6250.00");
  });

  it("supports flat tax and skips non-positive amounts", () => {
    const result = calculateEmployeePay(
      baseInput({
        baseSalary: "8000",
        components: [
          {
            componentId: "c1",
            code: "ZERO",
            name: "Unused deduction",
            type: "DEDUCTION",
            calculationType: "FIXED",
            amount: "0",
            percentage: "0",
            taxable: false,
            pensionable: false,
            sortOrder: 1,
          },
        ],
        adjustments: [
          {
            adjustmentId: "a1",
            componentId: null,
            description: "Zero adjustment",
            kind: "ADDITION",
            amount: "0",
          },
        ],
      }),
      rules({
        taxPolicy: { mode: "FLAT", ratePercent: "15", standardDeduction: "0", brackets: [] },
      }),
    );
    expect(result.grossPay).toBe("8000.00");
    expect(result.taxAmount).toBe("1200.00");
    expect(result.netPay).toBe("6800.00");
    expect(result.lines.some((line) => line.description === "Unused deduction")).toBe(false);
    expect(result.lines.some((line) => line.description === "Zero adjustment")).toBe(false);
  });
});
