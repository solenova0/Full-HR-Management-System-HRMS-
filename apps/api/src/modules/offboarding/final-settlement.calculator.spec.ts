import {
  calculateFinalSettlementEstimate,
  completedMonthsBetween,
  type FinalSettlementEstimateInput,
} from "./final-settlement.calculator";

const policy = {
  leaveEncashmentEnabled: true,
  gratuityEnabled: true,
  gratuityDaysPerYear: "30",
  gratuityEligibilityMonths: 12,
};

function baseInput(overrides: Partial<FinalSettlementEstimateInput> = {}): FinalSettlementEstimateInput {
  return {
    baseSalary: "6000.00",
    hireDate: new Date("2024-01-01T00:00:00.000Z"),
    lastWorkingDate: new Date("2026-12-31T00:00:00.000Z"),
    policy,
    leaveBalances: [
      {
        leaveTypeCode: "ANNUAL",
        year: 2026,
        entitledDays: "20",
        accruedDays: "4",
        carryOverDays: "2",
        usedDays: "7",
        pendingDays: "1",
        adjustmentDays: "0",
      },
      {
        leaveTypeCode: "UNPAID",
        year: 2026,
        entitledDays: "10",
        accruedDays: "0",
        carryOverDays: "0",
        usedDays: "0",
        pendingDays: "0",
        adjustmentDays: "0",
      },
      {
        leaveTypeCode: "ANNUAL",
        year: 2025,
        entitledDays: "20",
        accruedDays: "0",
        carryOverDays: "0",
        usedDays: "0",
        pendingDays: "0",
        adjustmentDays: "0",
      },
    ],
    unpaidLeaveTypeCodes: ["UNPAID"],
    currency: "usd",
    ...overrides,
  };
}

describe("final settlement calculator", () => {
  it("counts completed months accurately", () => {
    expect(completedMonthsBetween(new Date("2024-01-01T00:00:00.000Z"), new Date("2026-12-31T00:00:00.000Z"))).toBe(35);
    expect(completedMonthsBetween(new Date("2026-01-15T00:00:00.000Z"), new Date("2026-02-14T00:00:00.000Z"))).toBe(0);
    expect(completedMonthsBetween(new Date("2026-01-15T00:00:00.000Z"), new Date("2026-02-15T00:00:00.000Z"))).toBe(1);
  });

  it("calculates leave encashment and gratuity from policy and current-year balances", () => {
    const result = calculateFinalSettlementEstimate(baseInput());
    expect(result.completedMonths).toBe(35);
    expect(result.completedYears).toBe(2.92);
    expect(result.eligibleLeaveDays).toBe("18.00");
    expect(result.dailyRate).toBe("200.00");
    expect(result.leaveEncashment).toEqual({ enabled: true, amount: "3600.00" });
    expect(result.gratuity.eligible).toBe(true);
    expect(result.gratuity.amount).toBe("17500.00");
    expect(result.total).toBe("21100.00");
    expect(result.currency).toBe("USD");
  });

  it("suppresses gratuity below the eligibility threshold", () => {
    const result = calculateFinalSettlementEstimate(
      baseInput({ hireDate: new Date("2026-01-01T00:00:00.000Z"), lastWorkingDate: new Date("2026-11-30T00:00:00.000Z") }),
    );
    expect(result.gratuity.eligible).toBe(false);
    expect(result.gratuity.amount).toBe("0.00");
    expect(result.total).toBe(result.leaveEncashment.amount);
  });

  it("excludes negative balances and leave types marked unpaid", () => {
    const result = calculateFinalSettlementEstimate(
      baseInput({
        leaveBalances: [
          {
            leaveTypeCode: "ANNUAL",
            year: 2026,
            entitledDays: "10",
            accruedDays: "0",
            carryOverDays: "0",
            usedDays: "10",
            pendingDays: "0",
            adjustmentDays: "0",
          },
          {
            leaveTypeCode: "SICK",
            year: 2026,
            entitledDays: "5",
            accruedDays: "0",
            carryOverDays: "0",
            usedDays: "0",
            pendingDays: "0",
            adjustmentDays: "1",
          },
          {
            leaveTypeCode: "UNPAID",
            year: 2026,
            entitledDays: "20",
            accruedDays: "0",
            carryOverDays: "0",
            usedDays: "0",
            pendingDays: "0",
            adjustmentDays: "0",
          },
        ],
        unpaidLeaveTypeCodes: ["unpaid"],
      }),
    );
    expect(result.eligibleLeaveDays).toBe("6.00");
    expect(result.leaveEncashment.amount).toBe("1200.00");
  });

  it("uses a zero daily rate when no salary assignment exists", () => {
    const result = calculateFinalSettlementEstimate(baseInput({ baseSalary: null }));
    expect(result.eligibleLeaveDays).toBe("18.00");
    expect(result.dailyRate).toBe("0.00");
    expect(result.leaveEncashment.amount).toBe("0.00");
  });

  it("respects policy switches and missing salary assignments", () => {
    const noGratuity = calculateFinalSettlementEstimate(
      baseInput({ policy: { ...policy, gratuityEnabled: false } }),
    );
    expect(noGratuity.gratuity).toEqual({ enabled: false, eligible: false, amount: "0.00" });

    const noLeave = calculateFinalSettlementEstimate(
      baseInput({ policy: { ...policy, leaveEncashmentEnabled: false } }),
    );
    expect(noLeave.leaveEncashment).toEqual({ enabled: false, amount: "0.00" });

    const noSalary = calculateFinalSettlementEstimate(baseInput({ baseSalary: null }));
    expect(noSalary.baseSalary).toBeNull();
    expect(noSalary.total).toBe("0.00");
    expect(noSalary.gratuity.eligible).toBe(false);
  });
});
