import { round2 } from "./utils";

export type AccrualMethodValue = "MONTHLY_ACCRUAL" | "ANNUAL_GRANT" | "PER_HOUR_WORKED";

type NumericLike = number | string | { toString(): string };

export interface LeavePolicyLike {
  accrualMethod: AccrualMethodValue;
  accrualRateDays: NumericLike;
  entitlementDays: NumericLike;
  maxCarryOverDays: NumericLike;
  carryOverExpiryMonths: number;
  effectiveFrom: Date;
  effectiveTo?: Date | null;
  locationId?: string | null;
  employmentType?: string | null;
}

export interface LeaveBalanceLike {
  entitledDays: NumericLike;
  accruedDays: NumericLike;
  carryOverDays: NumericLike;
  adjustmentDays: NumericLike;
  usedDays: NumericLike;
  pendingDays: NumericLike;
}

export interface InitialBalance {
  entitledDays: number;
  accruedDays: number;
  carryOverDays: number;
}

export interface GrantResult {
  entitledDays: number;
  accruedDays: number;
}

export function toNumber(value: NumericLike | null | undefined): number {
  if (value === null || value === undefined) return 0;
  const parsed = Number(value.toString());
  return Number.isFinite(parsed) ? parsed : 0;
}

export function yearBounds(year: number): { start: Date; end: Date } {
  return { start: new Date(Date.UTC(year, 0, 1)), end: new Date(Date.UTC(year, 11, 31)) };
}

export function selectLeavePolicy<T extends LeavePolicyLike>(
  policies: T[],
  employee: { locationId: string | null; employmentType: string },
  year: number,
): T | null {
  const { start, end } = yearBounds(year);
  const matching = policies.filter((policy) => {
    if (policy.effectiveFrom.getTime() > end.getTime()) return false;
    if (policy.effectiveTo && policy.effectiveTo.getTime() < start.getTime()) return false;
    if (policy.locationId && policy.locationId !== employee.locationId) return false;
    if (policy.employmentType && policy.employmentType !== employee.employmentType) return false;
    return true;
  });
  matching.sort((a, b) => {
    const score = (policy: T) => (policy.locationId ? 2 : 0) + (policy.employmentType ? 1 : 0);
    return score(b) - score(a);
  });
  return matching[0] ?? null;
}

export function computeGrant(policy: LeavePolicyLike, year: number, asOf: Date): GrantResult {
  const entitlement = toNumber(policy.entitlementDays);
  let entitled = 0;
  let accrued = 0;
  if (policy.accrualMethod === "ANNUAL_GRANT") {
    if (policy.effectiveFrom.getTime() <= yearBounds(year).end.getTime()) entitled = entitlement;
  } else if (policy.accrualMethod === "MONTHLY_ACCRUAL") {
    const { start: yearStart, end: yearEnd } = yearBounds(year);
    const effectiveStart = policy.effectiveFrom.getTime() > yearStart.getTime() ? policy.effectiveFrom : yearStart;
    const asOfYear = asOf.getUTCFullYear();
    const effectiveAsOf = year < asOfYear ? yearEnd : year > asOfYear ? effectiveStart : asOf;
    if (effectiveAsOf.getTime() >= effectiveStart.getTime()) {
      let months =
        (effectiveAsOf.getUTCFullYear() - effectiveStart.getUTCFullYear()) * 12 +
        (effectiveAsOf.getUTCMonth() - effectiveStart.getUTCMonth()) +
        1;
      months = Math.max(0, Math.min(12, months));
      accrued = months * toNumber(policy.accrualRateDays);
      if (entitlement > 0) accrued = Math.min(accrued, entitlement);
    }
  }
  return { entitledDays: round2(entitled), accruedDays: round2(accrued) };
}

export function computeAvailable(balance: LeaveBalanceLike): number {
  return round2(
    toNumber(balance.entitledDays) +
      toNumber(balance.accruedDays) +
      toNumber(balance.carryOverDays) +
      toNumber(balance.adjustmentDays) -
      toNumber(balance.usedDays) -
      toNumber(balance.pendingDays),
  );
}

export function computeCarryOver(previousBalance: LeaveBalanceLike | null, maxCarryOverDays: NumericLike): number {
  const maxCarry = toNumber(maxCarryOverDays);
  if (maxCarry <= 0 || !previousBalance) return 0;
  const remaining = computeAvailable(previousBalance);
  return round2(Math.max(0, Math.min(remaining, maxCarry)));
}

export function computeInitialBalance(
  policy: LeavePolicyLike | null,
  previousBalance: LeaveBalanceLike | null,
  year: number,
  asOf: Date,
): InitialBalance {
  if (!policy) return { entitledDays: 0, accruedDays: 0, carryOverDays: 0 };
  const grant = computeGrant(policy, year, asOf);
  return {
    entitledDays: grant.entitledDays,
    accruedDays: grant.accruedDays,
    carryOverDays: computeCarryOver(previousBalance, policy.maxCarryOverDays),
  };
}

export function computeAccrualTopUp(
  balance: LeaveBalanceLike,
  policy: LeavePolicyLike,
  year: number,
  asOf: Date,
): number {
  if (policy.accrualMethod !== "MONTHLY_ACCRUAL") return 0;
  const target = computeGrant(policy, year, asOf).accruedDays;
  const delta = round2(target - toNumber(balance.accruedDays));
  return delta > 0 ? delta : 0;
}

export function carryOverExpiryDate(year: number, expiryMonths: number): Date {
  return new Date(Date.UTC(year, Math.max(0, expiryMonths), 1));
}

export function computeExpirableCarryOver(
  balance: LeaveBalanceLike,
  policy: LeavePolicyLike,
  year: number,
  asOf: Date,
): number {
  const carryOver = toNumber(balance.carryOverDays);
  if (carryOver <= 0) return 0;
  const expiryAt = carryOverExpiryDate(year, policy.carryOverExpiryMonths);
  if (asOf.getTime() < expiryAt.getTime()) return 0;
  const available = computeAvailable(balance);
  return round2(Math.min(carryOver, Math.max(0, available)));
}
