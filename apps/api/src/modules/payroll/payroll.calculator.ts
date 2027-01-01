import { Prisma } from "@prisma/client";

export type CalcComponentType = "EARNING" | "DEDUCTION" | "EMPLOYER_CONTRIBUTION";
export type CalcCalculationType = "FIXED" | "PERCENTAGE" | "PER_UNIT";
export type RoundingMode = "HALF_UP" | "HALF_EVEN" | "DOWN";
export type TaxMode = "NONE" | "FLAT" | "PROGRESSIVE";

export interface PayrollRulesSnapshot {
  version: number;
  effectiveFrom: string;
  updatedAt: string | null;
  currency: string;
  rounding: { scale: number; mode: RoundingMode };
  proration: { enabled: boolean; hoursPerDay: number };
  overtime: { enabled: boolean; multiplier: string };
  taxPolicy: {
    mode: TaxMode;
    ratePercent: string;
    standardDeduction: string;
    brackets: { upTo: string | null; ratePercent: string }[];
  };
  pensionPolicy: {
    enabled: boolean;
    employeeRatePercent: string;
    employerRatePercent: string;
    capBase: string | null;
  };
  unpaidLeaveTypeCodes: string[];
  finalSettlement: {
    leaveEncashmentEnabled: boolean;
    gratuityEnabled: boolean;
    gratuityDaysPerYear: string;
    gratuityEligibilityMonths: number;
  };
}

export function defaultPayrollRules(): PayrollRulesSnapshot {
  return {
    version: 1,
    effectiveFrom: "1970-01-01",
    updatedAt: null,
    currency: "USD",
    rounding: { scale: 2, mode: "HALF_UP" },
    proration: { enabled: true, hoursPerDay: 8 },
    overtime: { enabled: true, multiplier: "1.5" },
    taxPolicy: { mode: "NONE", ratePercent: "0", standardDeduction: "0", brackets: [] },
    pensionPolicy: { enabled: false, employeeRatePercent: "0", employerRatePercent: "0", capBase: null },
    unpaidLeaveTypeCodes: ["UNPAID"],
    finalSettlement: {
      leaveEncashmentEnabled: true,
      gratuityEnabled: true,
      gratuityDaysPerYear: "30",
      gratuityEligibilityMonths: 12,
    },
  };
}

export interface PayrollComponentInput {
  componentId: string;
  code: string;
  name: string;
  type: CalcComponentType;
  calculationType: CalcCalculationType;
  amount: string;
  percentage: string;
  taxable: boolean;
  pensionable: boolean;
  sortOrder: number;
}

export interface PayrollAdjustmentInput {
  adjustmentId: string;
  componentId: string | null;
  description: string;
  kind: "ADDITION" | "DEDUCTION";
  amount: string;
  taxable?: boolean;
  pensionable?: boolean;
}

export interface PayrollEmployeeCalculationInput {
  employeeId: string;
  baseSalary: string;
  currency: string;
  components: PayrollComponentInput[];
  adjustments: PayrollAdjustmentInput[];
  inputs: {
    totalWorkingDays: number;
    activeWorkingDays: number;
    unpaidLeaveDays: number;
    payableDays: number;
    overtimeMinutes: number;
    standardHours: number;
  };
}

export interface PayrollLineResult {
  componentId: string | null;
  description: string;
  type: CalcComponentType;
  calculationType: CalcCalculationType | null;
  quantity: string | null;
  rate: string | null;
  amount: string;
  taxable: boolean;
  employerContribution: boolean;
  sortOrder: number;
}

export interface PayrollCalculationResult {
  lines: PayrollLineResult[];
  grossPay: string;
  totalDeductions: string;
  netPay: string;
  employerCost: string;
  taxableIncome: string;
  taxAmount: string;
  pensionEmployee: string;
  pensionEmployer: string;
  baseSalaryProrated: string;
  prorationFactor: string;
}

const ZERO = new Prisma.Decimal(0);
const HUNDRED = new Prisma.Decimal(100);

function dec(value: Prisma.Decimal | string | number | null | undefined): Prisma.Decimal {
  if (value === null || value === undefined) return new Prisma.Decimal(0);
  return new Prisma.Decimal(value);
}

function roundingValue(mode: RoundingMode, decimal: typeof Prisma.Decimal): number {
  if (mode === "HALF_EVEN") return decimal.ROUND_HALF_EVEN;
  if (mode === "DOWN") return decimal.ROUND_DOWN;
  return decimal.ROUND_HALF_UP;
}

function roundMoney(value: Prisma.Decimal, rules: PayrollRulesSnapshot): Prisma.Decimal {
  const scale = Math.max(0, Math.min(2, rules.rounding.scale));
  return value.toDecimalPlaces(scale, roundingValue(rules.rounding.mode, Prisma.Decimal) as never);
}

function moneyString(value: Prisma.Decimal, rules: PayrollRulesSnapshot): string {
  return roundMoney(value, rules).toFixed(2);
}

function money(value: Prisma.Decimal, rules: PayrollRulesSnapshot): Prisma.Decimal {
  return new Prisma.Decimal(moneyString(value, rules));
}

function rateString(value: Prisma.Decimal): string | null {
  return value.isFinite() ? value.toDecimalPlaces(4).toFixed(4) : null;
}

export function calculateProgressiveTax(
  taxable: Prisma.Decimal,
  brackets: { upTo: string | null; ratePercent: string }[],
): Prisma.Decimal {
  if (taxable.lte(0)) return ZERO;
  const sorted = [...brackets].sort((a, b) => {
    if (a.upTo === null) return 1;
    if (b.upTo === null) return -1;
    return dec(a.upTo).comparedTo(dec(b.upTo));
  });
  let tax = ZERO;
  let lower = ZERO;
  for (const bracket of sorted) {
    const upper = bracket.upTo === null ? null : dec(bracket.upTo);
    if (upper !== null && upper.lte(lower)) continue;
    const sliceTop = upper === null ? taxable : Prisma.Decimal.min(taxable, upper);
    if (sliceTop.gt(lower)) {
      const slice = sliceTop.minus(lower);
      tax = tax.plus(slice.times(dec(bracket.ratePercent)).div(HUNDRED));
    }
    if (upper === null || taxable.lte(upper)) break;
    lower = upper;
  }
  return tax;
}

export function calculateEmployeePay(
  input: PayrollEmployeeCalculationInput,
  rules: PayrollRulesSnapshot,
): PayrollCalculationResult {
  const baseSalary = dec(input.baseSalary);
  const totalWorkingDays = Math.max(0, input.inputs.totalWorkingDays);
  const payableDays = Math.max(0, input.inputs.payableDays);
  const prorationFactor = rules.proration.enabled
    ? totalWorkingDays > 0
      ? Prisma.Decimal.min(1, dec(payableDays).div(totalWorkingDays))
      : new Prisma.Decimal(1)
    : new Prisma.Decimal(1);
  const baseSalaryProrated = money(baseSalary.times(prorationFactor), rules);

  const lines: PayrollLineResult[] = [];
  let gross = ZERO;
  let deductions = ZERO;
  let employerContributions = ZERO;
  let taxableBase = ZERO;
  let pensionableBase = ZERO;
  let sortCursor = 0;

  const pushLine = (line: Omit<PayrollLineResult, "sortOrder"> & { sortOrder?: number }): void => {
    lines.push({ ...line, sortOrder: line.sortOrder ?? sortCursor });
    sortCursor += 1;
  };

  if (baseSalaryProrated.gt(0)) {
    gross = gross.plus(baseSalaryProrated);
    taxableBase = taxableBase.plus(baseSalaryProrated);
    pensionableBase = pensionableBase.plus(baseSalaryProrated);
  }
  pushLine({
    componentId: null,
    description: "Base Salary",
    type: "EARNING",
    calculationType: "FIXED",
    quantity: prorationFactor.toDecimalPlaces(6).toFixed(6),
    rate: baseSalary.toDecimalPlaces(4).toFixed(4),
    amount: baseSalaryProrated.toFixed(2),
    taxable: true,
    employerContribution: false,
  });

  if (rules.overtime.enabled && input.inputs.overtimeMinutes > 0 && input.inputs.standardHours > 0 && baseSalary.gt(0)) {
    const hourlyRate = baseSalary.div(input.inputs.standardHours);
    const overtimeHours = dec(input.inputs.overtimeMinutes).div(60);
    const overtimeAmount = money(hourlyRate.times(overtimeHours).times(dec(rules.overtime.multiplier)), rules);
    if (overtimeAmount.gt(0)) {
      gross = gross.plus(overtimeAmount);
      taxableBase = taxableBase.plus(overtimeAmount);
      pushLine({
        componentId: null,
        description: "Overtime",
        type: "EARNING",
        calculationType: "PER_UNIT",
        quantity: overtimeHours.toDecimalPlaces(4).toFixed(4),
        rate: rateString(hourlyRate.times(dec(rules.overtime.multiplier))),
        amount: overtimeAmount.toFixed(2),
        taxable: true,
        employerContribution: false,
      });
    }
  }

  const components = [...input.components].sort((a, b) => a.sortOrder - b.sortOrder || a.code.localeCompare(b.code));
  for (const component of components) {
    let amount: Prisma.Decimal;
    let quantity: string | null = null;
    let rate: string | null = null;
    if (component.calculationType === "PERCENTAGE") {
      const percentage = dec(component.percentage);
      amount = money(baseSalaryProrated.times(percentage).div(HUNDRED), rules);
      rate = rateString(percentage);
      quantity = null;
    } else if (component.calculationType === "PER_UNIT") {
      const unitRate = dec(component.amount);
      amount = money(unitRate, rules);
      quantity = "1.0000";
      rate = rateString(unitRate);
    } else {
      const fixedAmount = dec(component.amount);
      amount = money(fixedAmount, rules);
      quantity = "1.0000";
      rate = rateString(fixedAmount);
    }
    if (amount.lte(0) && component.type !== "EARNING") continue;
    if (component.type === "EARNING") {
      gross = gross.plus(amount);
      if (component.taxable) taxableBase = taxableBase.plus(amount);
      if (component.pensionable) pensionableBase = pensionableBase.plus(amount);
    } else if (component.type === "DEDUCTION") {
      deductions = deductions.plus(amount);
    } else {
      employerContributions = employerContributions.plus(amount);
    }
    pushLine({
      componentId: component.componentId,
      description: component.name,
      type: component.type,
      calculationType: component.calculationType,
      quantity,
      rate,
      amount: amount.toFixed(2),
      taxable: component.taxable,
      employerContribution: component.type === "EMPLOYER_CONTRIBUTION",
    });
  }

  for (const adjustment of input.adjustments) {
    const amount = money(dec(adjustment.amount).abs(), rules);
    if (amount.lte(0)) continue;
    if (adjustment.kind === "ADDITION") {
      gross = gross.plus(amount);
      if (adjustment.taxable !== false) taxableBase = taxableBase.plus(amount);
      if (adjustment.pensionable === true) pensionableBase = pensionableBase.plus(amount);
      pushLine({
        componentId: adjustment.componentId,
        description: adjustment.description,
        type: "EARNING",
        calculationType: "FIXED",
        quantity: "1.0000",
        rate: rateString(amount),
        amount: amount.toFixed(2),
        taxable: adjustment.taxable !== false,
        employerContribution: false,
      });
    } else {
      deductions = deductions.plus(amount);
      pushLine({
        componentId: adjustment.componentId,
        description: adjustment.description,
        type: "DEDUCTION",
        calculationType: "FIXED",
        quantity: "1.0000",
        rate: rateString(amount),
        amount: amount.toFixed(2),
        taxable: false,
        employerContribution: false,
      });
    }
  }

  const standardDeduction = dec(rules.taxPolicy.standardDeduction);
  const taxableIncome = Prisma.Decimal.max(ZERO, taxableBase.minus(standardDeduction));
  let taxAmount = ZERO;
  if (rules.taxPolicy.mode === "FLAT") {
    taxAmount = money(taxableIncome.times(dec(rules.taxPolicy.ratePercent)).div(HUNDRED), rules);
  } else if (rules.taxPolicy.mode === "PROGRESSIVE") {
    taxAmount = money(calculateProgressiveTax(taxableIncome, rules.taxPolicy.brackets), rules);
  }
  if (taxAmount.gt(0)) {
    deductions = deductions.plus(taxAmount);
    pushLine({
      componentId: null,
      description: "Income Tax",
      type: "DEDUCTION",
      calculationType: null,
      quantity: null,
      rate: rules.taxPolicy.mode === "FLAT" ? rateString(dec(rules.taxPolicy.ratePercent)) : null,
      amount: taxAmount.toFixed(2),
      taxable: false,
      employerContribution: false,
    });
  }

  let pensionEmployee = ZERO;
  let pensionEmployer = ZERO;
  if (rules.pensionPolicy.enabled) {
    let pensionBase = pensionableBase;
    if (rules.pensionPolicy.capBase !== null) {
      pensionBase = Prisma.Decimal.min(pensionBase, dec(rules.pensionPolicy.capBase));
    }
    pensionBase = Prisma.Decimal.max(ZERO, pensionBase);
    pensionEmployee = money(pensionBase.times(dec(rules.pensionPolicy.employeeRatePercent)).div(HUNDRED), rules);
    pensionEmployer = money(pensionBase.times(dec(rules.pensionPolicy.employerRatePercent)).div(HUNDRED), rules);
    if (pensionEmployee.gt(0)) {
      deductions = deductions.plus(pensionEmployee);
      pushLine({
        componentId: null,
        description: "Pension (Employee)",
        type: "DEDUCTION",
        calculationType: null,
        quantity: null,
        rate: rateString(dec(rules.pensionPolicy.employeeRatePercent)),
        amount: pensionEmployee.toFixed(2),
        taxable: false,
        employerContribution: false,
      });
    }
    if (pensionEmployer.gt(0)) {
      employerContributions = employerContributions.plus(pensionEmployer);
      pushLine({
        componentId: null,
        description: "Pension (Employer)",
        type: "EMPLOYER_CONTRIBUTION",
        calculationType: null,
        quantity: null,
        rate: rateString(dec(rules.pensionPolicy.employerRatePercent)),
        amount: pensionEmployer.toFixed(2),
        taxable: false,
        employerContribution: true,
      });
    }
  }

  const netPay = gross.minus(deductions);
  const employerCost = gross.plus(employerContributions);

  return {
    lines,
    grossPay: moneyString(gross, rules),
    totalDeductions: moneyString(deductions, rules),
    netPay: moneyString(netPay, rules),
    employerCost: moneyString(employerCost, rules),
    taxableIncome: moneyString(taxableIncome, rules),
    taxAmount: moneyString(taxAmount, rules),
    pensionEmployee: moneyString(pensionEmployee, rules),
    pensionEmployer: moneyString(pensionEmployer, rules),
    baseSalaryProrated: moneyString(baseSalaryProrated, rules),
    prorationFactor: prorationFactor.toFixed(6),
  };
}
