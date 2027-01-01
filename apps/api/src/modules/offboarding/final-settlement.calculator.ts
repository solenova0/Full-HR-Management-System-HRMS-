import { Prisma } from "@prisma/client";

export interface FinalSettlementPolicy {
  leaveEncashmentEnabled: boolean;
  gratuityEnabled: boolean;
  gratuityDaysPerYear: string;
  gratuityEligibilityMonths: number;
}

export interface LeaveBalanceInput {
  leaveTypeCode: string;
  year: number;
  entitledDays: Prisma.Decimal | string | number;
  accruedDays: Prisma.Decimal | string | number;
  carryOverDays: Prisma.Decimal | string | number;
  usedDays: Prisma.Decimal | string | number;
  pendingDays: Prisma.Decimal | string | number;
  adjustmentDays: Prisma.Decimal | string | number;
}

export interface FinalSettlementEstimateInput {
  baseSalary: Prisma.Decimal | string | number | null;
  hireDate: Date;
  lastWorkingDate: Date;
  policy: FinalSettlementPolicy;
  leaveBalances: LeaveBalanceInput[];
  unpaidLeaveTypeCodes: string[];
  currency: string;
}

export interface FinalSettlementEstimate {
  currency: string;
  baseSalary: string | null;
  completedMonths: number;
  completedYears: number;
  leaveBalanceYear: number;
  eligibleLeaveDays: string;
  dailyRate: string;
  leaveEncashment: { enabled: boolean; amount: string };
  gratuity: { enabled: boolean; eligible: boolean; amount: string };
  total: string;
}

function dec(value: Prisma.Decimal | string | number | null | undefined): Prisma.Decimal {
  if (value === null || value === undefined) return new Prisma.Decimal(0);
  return new Prisma.Decimal(value);
}

function money(value: Prisma.Decimal): string {
  return value.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP).toFixed(2);
}

export function completedMonthsBetween(start: Date, end: Date): number {
  const months = (end.getUTCFullYear() - start.getUTCFullYear()) * 12 + (end.getUTCMonth() - start.getUTCMonth());
  return Math.max(0, months - (end.getUTCDate() < start.getUTCDate() ? 1 : 0));
}

export function calculateFinalSettlementEstimate(input: FinalSettlementEstimateInput): FinalSettlementEstimate {
  const baseSalary = input.baseSalary === null ? null : dec(input.baseSalary);
  const completedMonths = completedMonthsBetween(input.hireDate, input.lastWorkingDate);
  const completedYears = completedMonths / 12;
  const leaveBalanceYear = input.lastWorkingDate.getUTCFullYear();
  const unpaidCodes = new Set(input.unpaidLeaveTypeCodes.map((code) => code.toUpperCase()));
  let eligibleLeaveDays = new Prisma.Decimal(0);
  for (const balance of input.leaveBalances) {
    if (balance.year !== leaveBalanceYear) continue;
    if (unpaidCodes.has(balance.leaveTypeCode.toUpperCase())) continue;
    const available = dec(balance.entitledDays)
      .add(dec(balance.accruedDays))
      .add(dec(balance.carryOverDays))
      .add(dec(balance.adjustmentDays))
      .sub(dec(balance.usedDays))
      .sub(dec(balance.pendingDays));
    if (available.gt(0)) eligibleLeaveDays = eligibleLeaveDays.add(available);
  }
  const dailyRate = baseSalary === null ? new Prisma.Decimal(0) : baseSalary.div(30);
  const leaveAmount = input.policy.leaveEncashmentEnabled ? eligibleLeaveDays.mul(dailyRate) : new Prisma.Decimal(0);
  const gratuityEligible =
    input.policy.gratuityEnabled &&
    baseSalary !== null &&
    completedMonths >= input.policy.gratuityEligibilityMonths &&
    input.policy.gratuityEligibilityMonths >= 0;
  let gratuityAmount = new Prisma.Decimal(0);
  if (gratuityEligible && baseSalary !== null) {
    const daysPerYear = dec(input.policy.gratuityDaysPerYear);
    gratuityAmount = baseSalary.mul(daysPerYear.div(30)).mul(completedMonths).div(12);
  }
  const total = leaveAmount.add(gratuityAmount);
  return {
    currency: input.currency.toUpperCase(),
    baseSalary: baseSalary === null ? null : money(baseSalary),
    completedMonths,
    completedYears: Number(completedYears.toFixed(2)),
    leaveBalanceYear,
    eligibleLeaveDays: money(eligibleLeaveDays),
    dailyRate: money(dailyRate),
    leaveEncashment: {
      enabled: input.policy.leaveEncashmentEnabled,
      amount: money(leaveAmount),
    },
    gratuity: {
      enabled: input.policy.gratuityEnabled,
      eligible: gratuityEligible,
      amount: money(gratuityAmount),
    },
    total: money(total),
  };
}
