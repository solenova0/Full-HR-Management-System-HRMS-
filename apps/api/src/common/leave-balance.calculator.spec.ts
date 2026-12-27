import {
  carryOverExpiryDate,
  computeAccrualTopUp,
  computeAvailable,
  computeCarryOver,
  computeExpirableCarryOver,
  computeGrant,
  computeInitialBalance,
  selectLeavePolicy,
  type LeaveBalanceLike,
  type LeavePolicyLike,
} from "./leave-balance.calculator";

function policy(overrides: Partial<LeavePolicyLike> = {}): LeavePolicyLike {
  return {
    accrualMethod: "MONTHLY_ACCRUAL",
    accrualRateDays: 1.75,
    entitlementDays: 21,
    maxCarryOverDays: 5,
    carryOverExpiryMonths: 3,
    effectiveFrom: new Date(Date.UTC(2020, 0, 1)),
    effectiveTo: null,
    locationId: null,
    employmentType: null,
    ...overrides,
  };
}

function balance(overrides: Partial<LeaveBalanceLike> = {}): LeaveBalanceLike {
  return {
    entitledDays: 0,
    accruedDays: 0,
    carryOverDays: 0,
    adjustmentDays: 0,
    usedDays: 0,
    pendingDays: 0,
    ...overrides,
  };
}

describe("leave balance calculator", () => {
  it("computes monthly accrual with entitlement cap", () => {
    const result = computeGrant(policy({ accrualRateDays: 2, entitlementDays: 10 }), 2026, new Date(Date.UTC(2026, 7, 15)));
    expect(result).toEqual({ entitledDays: 0, accruedDays: 10 });
  });

  it("grants annual entitlement", () => {
    const result = computeGrant(
      policy({ accrualMethod: "ANNUAL_GRANT", entitlementDays: 20 }),
      2026,
      new Date(Date.UTC(2026, 0, 2)),
    );
    expect(result).toEqual({ entitledDays: 20, accruedDays: 0 });
  });

  it("selects the most specific eligible policy", () => {
    const generic = policy({ effectiveFrom: new Date(Date.UTC(2024, 0, 1)) });
    const location = policy({ locationId: "loc-1", effectiveFrom: new Date(Date.UTC(2025, 0, 1)) });
    const both = policy({ locationId: "loc-1", employmentType: "FULL_TIME", effectiveFrom: new Date(Date.UTC(2021, 0, 1)) });
    const expired = policy({ locationId: "loc-1", employmentType: "FULL_TIME", effectiveTo: new Date(Date.UTC(2025, 11, 31)) });
    const selected = selectLeavePolicy(
      [generic, location, both, expired],
      { locationId: "loc-1", employmentType: "FULL_TIME" },
      2026,
    );
    expect(selected).toBe(both);
  });

  it("caps carry-over to available balance and max carry-over", () => {
    expect(computeCarryOver(balance({ entitledDays: 10, usedDays: 7 }), 5)).toBe(3);
    expect(computeCarryOver(balance({ entitledDays: 10 }), 5)).toBe(5);
    expect(computeCarryOver(null, 5)).toBe(0);
  });

  it("computes initial balance from grant and previous year", () => {
    const initial = computeInitialBalance(
      policy(),
      balance({ entitledDays: 21, accruedDays: 7, usedDays: 20 }),
      2026,
      new Date(Date.UTC(2026, 0, 10)),
    );
    expect(initial).toEqual({ entitledDays: 0, accruedDays: 1.75, carryOverDays: 5 });
  });

  it("tops up existing balance without lowering it", () => {
    const existing = balance({ accruedDays: 1.75 });
    expect(computeAccrualTopUp(existing, policy(), 2026, new Date(Date.UTC(2026, 1, 5)))).toBe(1.75);
    expect(computeAccrualTopUp(balance({ accruedDays: 5.25 }), policy(), 2026, new Date(Date.UTC(2026, 1, 5)))).toBe(0);
  });

  it("expires carry-over only after the expiry month boundary and never below zero available", () => {
    expect(carryOverExpiryDate(2026, 3)).toEqual(new Date(Date.UTC(2026, 3, 1)));
    const withCarry = balance({ accruedDays: 1, carryOverDays: 5, usedDays: 4 });
    expect(computeExpirableCarryOver(withCarry, policy(), 2026, new Date(Date.UTC(2026, 2, 31)))).toBe(0);
    expect(computeExpirableCarryOver(withCarry, policy(), 2026, new Date(Date.UTC(2026, 3, 1)))).toBe(2);
  });

  it("computes available days", () => {
    expect(
      computeAvailable(balance({ entitledDays: 10, accruedDays: 2, carryOverDays: 1, adjustmentDays: 1, usedDays: 3, pendingDays: 2 })),
    ).toBe(9);
  });
});
