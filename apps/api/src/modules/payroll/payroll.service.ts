import { HttpException, Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { AccessService } from "../../common/access.service";
import { AuditService } from "../../common/audit.service";
import type { AuthUser } from "../../common/decorators";
import type {
  CreatePayrollPeriodDto,
  CreatePayrollRunDto,
  CreateSalaryAssignmentDto,
  CreateSalaryComponentDto,
  CreateSalaryStructureDto,
  PayrollAdjustmentDto,
  PayrollListQueryDto,
  PayrollRulesDto,
  PayrollRunDecisionDto,
  PayslipListQueryDto,
  UpdateSalaryAssignmentDto,
  UpdateSalaryComponentDto,
  UpdateSalaryStructureDto,
} from "../../common/dto";
import { badRequest, conflict, forbidden, notFound } from "../../common/errors";
import { NumberSequenceService } from "../../common/number-sequence.service";
import { OutboxService } from "../../common/outbox.service";
import { pageArgs, paginated } from "../../common/pagination";
import { TenantPrismaService } from "../../common/prisma/tenant-prisma.service";
import { canonicalize, eachDate, parseDateOnly, sha256Hex } from "../../common/utils";
import {
  calculateEmployeePay,
  defaultPayrollRules,
  type CalcCalculationType,
  type CalcComponentType,
  type PayrollAdjustmentInput,
  type PayrollComponentInput,
  type PayrollEmployeeCalculationInput,
  type PayrollRulesSnapshot,
  type RoundingMode,
  type TaxMode,
} from "./payroll.calculator";
import { renderPayslipPdf } from "./payslip-pdf";

interface PayrollRulesPatch {
  effectiveFrom?: string;
  currency?: string;
  rounding?: { scale?: number; mode?: RoundingMode };
  proration?: { enabled?: boolean; hoursPerDay?: number };
  overtime?: { enabled?: boolean; multiplier?: string };
  taxPolicy?: {
    mode?: TaxMode;
    ratePercent?: string;
    standardDeduction?: string;
    brackets?: { upTo: string | null; ratePercent: string }[];
  };
  pensionPolicy?: {
    enabled?: boolean;
    employeeRatePercent?: string;
    employerRatePercent?: string;
    capBase?: string | null;
  };
  unpaidLeaveTypeCodes?: string[];
  finalSettlement?: {
    leaveEncashmentEnabled?: boolean;
    gratuityEnabled?: boolean;
    gratuityDaysPerYear?: string;
    gratuityEligibilityMonths?: number;
  };
}

const CALCULABLE_RUN_STATUSES: readonly string[] = ["DRAFT", "CALCULATED", "FAILED"];
export const EDITABLE_ADJUSTMENT_RUN_STATUSES: readonly string[] = ["DRAFT", "CALCULATED", "FAILED"];
const ACTIVE_RUN_STATUSES: readonly string[] = ["DRAFT", "CALCULATING", "CALCULATED", "PENDING_APPROVAL", "APPROVED"];
const COMPONENT_TYPE_SET = new Set(["EARNING", "DEDUCTION", "EMPLOYER_CONTRIBUTION"]);

function dec(value: Prisma.Decimal | string | number | null | undefined): Prisma.Decimal {
  if (value === null || value === undefined) return new Prisma.Decimal(0);
  return new Prisma.Decimal(value);
}

function num(value: Prisma.Decimal | number | string | null | undefined): number {
  if (value === null || value === undefined) return 0;
  return Number(value.toString());
}

export function moneyString(value: Prisma.Decimal | string | number): string {
  return dec(value).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP).toFixed(2);
}

function isoTimestamp(): string {
  return new Date().toISOString();
}

@Injectable()
export class PayrollService {
  constructor(
    private readonly tenantPrisma: TenantPrismaService,
    private readonly audit: AuditService,
    private readonly access: AccessService,
    private readonly sequences: NumberSequenceService,
    private readonly outbox: OutboxService,
  ) {}

  private normalizeRules(raw: unknown): PayrollRulesSnapshot {
    const base = defaultPayrollRules();
    if (!raw || typeof raw !== "object") return base;
    const value = raw as Record<string, unknown>;
    return this.applyRulesPatch(base, value as PayrollRulesPatch, value);
  }

  private applyRulesPatch(
    base: PayrollRulesSnapshot,
    patch: PayrollRulesPatch,
    meta?: Record<string, unknown>,
  ): PayrollRulesSnapshot {
    const tax = patch.taxPolicy ?? {};
    const pension = patch.pensionPolicy ?? {};
    return {
      version: meta && typeof meta.version === "number" ? meta.version : base.version,
      effectiveFrom:
        typeof meta?.effectiveFrom === "string"
          ? meta.effectiveFrom
          : patch.effectiveFrom ?? base.effectiveFrom,
      updatedAt: typeof meta?.updatedAt === "string" ? meta.updatedAt : base.updatedAt,
      currency: (patch.currency ?? base.currency).toUpperCase(),
      rounding: { ...base.rounding, ...(patch.rounding ?? {}) },
      proration: { ...base.proration, ...(patch.proration ?? {}) },
      overtime: {
        enabled: patch.overtime?.enabled ?? base.overtime.enabled,
        multiplier: patch.overtime?.multiplier !== undefined ? String(patch.overtime.multiplier) : base.overtime.multiplier,
      },
      taxPolicy: {
        mode: tax.mode ?? base.taxPolicy.mode,
        ratePercent: tax.ratePercent !== undefined ? String(tax.ratePercent) : base.taxPolicy.ratePercent,
        standardDeduction:
          tax.standardDeduction !== undefined ? String(tax.standardDeduction) : base.taxPolicy.standardDeduction,
        brackets: tax.brackets ?? base.taxPolicy.brackets,
      },
      pensionPolicy: {
        enabled: pension.enabled ?? base.pensionPolicy.enabled,
        employeeRatePercent:
          pension.employeeRatePercent !== undefined
            ? String(pension.employeeRatePercent)
            : base.pensionPolicy.employeeRatePercent,
        employerRatePercent:
          pension.employerRatePercent !== undefined
            ? String(pension.employerRatePercent)
            : base.pensionPolicy.employerRatePercent,
        capBase:
          pension.capBase !== undefined
            ? pension.capBase === null
              ? null
              : String(pension.capBase)
            : base.pensionPolicy.capBase,
      },
      unpaidLeaveTypeCodes: patch.unpaidLeaveTypeCodes ?? base.unpaidLeaveTypeCodes,
      finalSettlement: {
        leaveEncashmentEnabled:
          patch.finalSettlement?.leaveEncashmentEnabled ?? base.finalSettlement.leaveEncashmentEnabled,
        gratuityEnabled: patch.finalSettlement?.gratuityEnabled ?? base.finalSettlement.gratuityEnabled,
        gratuityDaysPerYear:
          patch.finalSettlement?.gratuityDaysPerYear !== undefined
            ? String(patch.finalSettlement.gratuityDaysPerYear)
            : base.finalSettlement.gratuityDaysPerYear,
        gratuityEligibilityMonths:
          patch.finalSettlement?.gratuityEligibilityMonths ?? base.finalSettlement.gratuityEligibilityMonths,
      },
    };
  }

  private validateRules(rules: PayrollRulesSnapshot): void {
    const fail = (message: string) => {
      throw badRequest("INVALID_PAYROLL_RULES", message);
    };
    if (!/^[A-Za-z]{3}$/.test(rules.currency)) fail("currency must be a 3-letter code");
    if (rules.proration.hoursPerDay <= 0 || rules.proration.hoursPerDay > 24) fail("hoursPerDay must be between 0 and 24");
    if (dec(rules.overtime.multiplier).lte(0)) fail("overtime multiplier must be positive");
    if (dec(rules.taxPolicy.ratePercent).lt(0) || dec(rules.taxPolicy.ratePercent).gt(100)) {
      fail("tax ratePercent must be between 0 and 100");
    }
    if (dec(rules.taxPolicy.standardDeduction).lt(0)) fail("standardDeduction cannot be negative");
    if (dec(rules.pensionPolicy.employeeRatePercent).lt(0) || dec(rules.pensionPolicy.employeeRatePercent).gt(100)) {
      fail("pension employeeRatePercent must be between 0 and 100");
    }
    if (dec(rules.pensionPolicy.employerRatePercent).lt(0) || dec(rules.pensionPolicy.employerRatePercent).gt(100)) {
      fail("pension employerRatePercent must be between 0 and 100");
    }
    if (rules.pensionPolicy.capBase !== null && dec(rules.pensionPolicy.capBase).lt(0)) {
      fail("pension capBase cannot be negative");
    }
    if (dec(rules.finalSettlement.gratuityDaysPerYear).lte(0) || dec(rules.finalSettlement.gratuityDaysPerYear).gt(365)) {
      fail("gratuityDaysPerYear must be between 0 and 365");
    }
    if (
      !Number.isInteger(rules.finalSettlement.gratuityEligibilityMonths) ||
      rules.finalSettlement.gratuityEligibilityMonths < 0 ||
      rules.finalSettlement.gratuityEligibilityMonths > 120
    ) {
      fail("gratuityEligibilityMonths must be an integer between 0 and 120");
    }
    let previous = dec(0);
    let nullSeen = false;
    for (const bracket of rules.taxPolicy.brackets) {
      if (nullSeen) fail("A tax bracket with null upTo must be the last bracket");
      const rate = dec(bracket.ratePercent);
      if (rate.lt(0) || rate.gt(100)) fail("tax bracket ratePercent must be between 0 and 100");
      if (bracket.upTo === null) {
        nullSeen = true;
        continue;
      }
      const upTo = dec(bracket.upTo);
      if (upTo.lte(previous)) fail("Tax brackets must be in strictly ascending order");
      previous = upTo;
    }
  }

  private async loadRules(tx: Prisma.TransactionClient, tenantId: string): Promise<PayrollRulesSnapshot> {
    const settings = await tx.tenantSettings.findUnique({ where: { tenantId } });
    const features = (settings?.features ?? {}) as Record<string, unknown>;
    return this.normalizeRules(features.payrollRules);
  }

  async getRules(user: AuthUser): Promise<PayrollRulesSnapshot> {
    return this.tenantPrisma.run(user.tenantId, (tx) => this.loadRules(tx, user.tenantId));
  }

  async updateRules(user: AuthUser, input: PayrollRulesDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const existing = await this.loadRules(tx, user.tenantId);
      const merged = this.applyRulesPatch(existing, input as PayrollRulesPatch);
      const rules: PayrollRulesSnapshot = {
        ...merged,
        version: existing.version + 1,
        effectiveFrom: input.effectiveFrom ?? isoTimestamp().slice(0, 10),
        updatedAt: isoTimestamp(),
      };
      this.validateRules(rules);
      const settings = await tx.tenantSettings.findUnique({ where: { tenantId: user.tenantId } });
      const features = { ...((settings?.features ?? {}) as Record<string, unknown>), payrollRules: rules };
      await tx.tenantSettings.upsert({
        where: { tenantId: user.tenantId },
        update: { features: features as unknown as Prisma.InputJsonValue },
        create: { tenantId: user.tenantId, features: features as unknown as Prisma.InputJsonValue },
      });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "payroll_rules.updated",
        entityType: "PayrollRules",
        entityId: String(rules.version),
        before: { version: existing.version, effectiveFrom: existing.effectiveFrom },
        after: { version: rules.version, effectiveFrom: rules.effectiveFrom },
        metadata: { ruleHash: sha256Hex(canonicalize(rules)) },
      });
      return rules;
    });
  }

  async listComponents(user: AuthUser, query: PayrollListQueryDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const { skip, take, page, pageSize } = pageArgs(query);
      const where: Prisma.SalaryComponentWhereInput = {
        tenantId: user.tenantId,
        ...(query.search
          ? {
              OR: [
                { name: { contains: query.search, mode: "insensitive" } },
                { code: { contains: query.search, mode: "insensitive" } },
              ],
            }
          : {}),
        ...(query.status && COMPONENT_TYPE_SET.has(query.status) ? { type: query.status as never } : {}),
      };
      const [rows, total] = await Promise.all([
        tx.salaryComponent.findMany({ where, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], skip, take }),
        tx.salaryComponent.count({ where }),
      ]);
      return paginated(rows, total, page, pageSize);
    });
  }

  async createComponent(user: AuthUser, input: CreateSalaryComponentDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const code = input.code.toUpperCase();
      const duplicate = await tx.salaryComponent.findUnique({ where: { tenantId_code: { tenantId: user.tenantId, code } } });
      if (duplicate) throw conflict("SALARY_COMPONENT_CODE_TAKEN", "A salary component with this code already exists");
      if (dec(input.defaultAmount).lt(0)) throw badRequest("INVALID_AMOUNT", "defaultAmount cannot be negative");
      if (dec(input.defaultPercentage).lt(0) || dec(input.defaultPercentage).gt(100)) {
        throw badRequest("INVALID_PERCENTAGE", "defaultPercentage must be between 0 and 100");
      }
      const component = await tx.salaryComponent.create({
        data: { ...input, code, tenantId: user.tenantId },
      });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "salary_component.created",
        entityType: "SalaryComponent",
        entityId: component.id,
        after: { name: component.name, code: component.code, type: component.type, calculationType: component.calculationType },
      });
      return component;
    });
  }

  async updateComponent(user: AuthUser, id: string, input: UpdateSalaryComponentDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const existing = await tx.salaryComponent.findUnique({ where: { id } });
      if (!existing || existing.tenantId !== user.tenantId) {
        throw notFound("SALARY_COMPONENT_NOT_FOUND", "Salary component not found");
      }
      if (input.code) {
        const code = input.code.toUpperCase();
        const duplicate = await tx.salaryComponent.findUnique({ where: { tenantId_code: { tenantId: user.tenantId, code } } });
        if (duplicate && duplicate.id !== id) {
          throw conflict("SALARY_COMPONENT_CODE_TAKEN", "A salary component with this code already exists");
        }
      }
      if (input.defaultAmount !== undefined && dec(input.defaultAmount).lt(0)) {
        throw badRequest("INVALID_AMOUNT", "defaultAmount cannot be negative");
      }
      if (input.defaultPercentage !== undefined) {
        const percentage = dec(input.defaultPercentage);
        if (percentage.lt(0) || percentage.gt(100)) {
          throw badRequest("INVALID_PERCENTAGE", "defaultPercentage must be between 0 and 100");
        }
      }
      const updated = await tx.salaryComponent.update({
        where: { id },
        data: { ...input, ...(input.code ? { code: input.code.toUpperCase() } : {}) },
      });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "salary_component.updated",
        entityType: "SalaryComponent",
        entityId: id,
        before: {
          name: existing.name,
          code: existing.code,
          type: existing.type,
          defaultAmount: existing.defaultAmount.toString(),
          defaultPercentage: existing.defaultPercentage.toString(),
        },
        after: {
          name: updated.name,
          code: updated.code,
          type: updated.type,
          defaultAmount: updated.defaultAmount.toString(),
          defaultPercentage: updated.defaultPercentage.toString(),
        },
      });
      return updated;
    });
  }

  async deleteComponent(user: AuthUser, id: string) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const existing = await tx.salaryComponent.findUnique({ where: { id } });
      if (!existing || existing.tenantId !== user.tenantId) {
        throw notFound("SALARY_COMPONENT_NOT_FOUND", "Salary component not found");
      }
      const [structureCount, lineCount, adjustmentCount] = await Promise.all([
        tx.salaryStructureComponent.count({ where: { componentId: id } }),
        tx.payrollRunLine.count({ where: { componentId: id } }),
        tx.payrollAdjustment.count({ where: { componentId: id } }),
      ]);
      if (structureCount + lineCount + adjustmentCount > 0) {
        const updated = await tx.salaryComponent.update({ where: { id }, data: { isActive: false } });
        await this.audit.record(tx, {
          tenantId: user.tenantId,
          action: "salary_component.deactivated",
          entityType: "SalaryComponent",
          entityId: id,
          before: { code: existing.code, isActive: existing.isActive },
          after: { code: updated.code, isActive: updated.isActive },
        });
        return { deleted: true, deactivated: true, component: updated };
      }
      await tx.salaryComponent.delete({ where: { id } });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "salary_component.deleted",
        entityType: "SalaryComponent",
        entityId: id,
        before: { name: existing.name, code: existing.code },
      });
      return { deleted: true, deactivated: false };
    });
  }

  private async structureDetails(
    tx: Prisma.TransactionClient,
    tenantId: string,
    structureIds: string[],
  ) {
    if (structureIds.length === 0) return new Map<string, unknown[]>();
    const links = await tx.salaryStructureComponent.findMany({
      where: { tenantId, structureId: { in: structureIds } },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    });
    const componentIds = [...new Set(links.map((link) => link.componentId))];
    const components = componentIds.length
      ? await tx.salaryComponent.findMany({ where: { tenantId, id: { in: componentIds } } })
      : [];
    const componentById = new Map(components.map((component) => [component.id, component]));
    const result = new Map<string, unknown[]>();
    for (const link of links) {
      const list = result.get(link.structureId) ?? [];
      const component = componentById.get(link.componentId);
      list.push({
        ...link,
        component: component ?? null,
      });
      result.set(link.structureId, list);
    }
    return result;
  }

  async listStructures(user: AuthUser, query: PayrollListQueryDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const { skip, take, page, pageSize } = pageArgs(query);
      const where: Prisma.SalaryStructureWhereInput = {
        tenantId: user.tenantId,
        ...(query.search
          ? {
              OR: [
                { name: { contains: query.search, mode: "insensitive" } },
                { code: { contains: query.search, mode: "insensitive" } },
              ],
            }
          : {}),
        ...(query.status && ["DRAFT", "ACTIVE", "ARCHIVED"].includes(query.status)
          ? { status: query.status as never }
          : {}),
      };
      const [rows, total] = await Promise.all([
        tx.salaryStructure.findMany({ where, orderBy: { name: "asc" }, skip, take }),
        tx.salaryStructure.count({ where }),
      ]);
      const details = await this.structureDetails(tx, user.tenantId, rows.map((row) => row.id));
      return paginated(
        rows.map((row) => ({ ...row, components: details.get(row.id) ?? [] })),
        total,
        page,
        pageSize,
      );
    });
  }

  private async validateStructureComponents(
    tx: Prisma.TransactionClient,
    tenantId: string,
    components: CreateSalaryStructureDto["components"],
  ) {
    const seen = new Set<string>();
    for (const item of components) {
      if (seen.has(item.componentId)) throw badRequest("DUPLICATE_COMPONENT", "A component may only appear once in a structure");
      seen.add(item.componentId);
      const component = await tx.salaryComponent.findUnique({ where: { id: item.componentId } });
      if (!component || component.tenantId !== tenantId) {
        throw badRequest("INVALID_COMPONENT", "Salary component not found");
      }
      if (item.amountOverride !== undefined && item.amountOverride !== null && dec(item.amountOverride).lt(0)) {
        throw badRequest("INVALID_AMOUNT_OVERRIDE", "amountOverride cannot be negative");
      }
      if (item.percentageOverride !== undefined && item.percentageOverride !== null) {
        const pct = dec(item.percentageOverride);
        if (pct.lt(0) || pct.gt(100)) {
          throw badRequest("INVALID_PERCENTAGE_OVERRIDE", "percentageOverride must be between 0 and 100");
        }
      }
    }
  }

  async createStructure(user: AuthUser, input: CreateSalaryStructureDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const code = input.code.toUpperCase();
      const duplicate = await tx.salaryStructure.findUnique({ where: { tenantId_code: { tenantId: user.tenantId, code } } });
      if (duplicate) throw conflict("SALARY_STRUCTURE_CODE_TAKEN", "A salary structure with this code already exists");
      await this.validateStructureComponents(tx, user.tenantId, input.components);
      const structure = await tx.salaryStructure.create({
        data: {
          tenantId: user.tenantId,
          name: input.name,
          code,
          description: input.description,
          status: input.status,
        },
      });
      await tx.salaryStructureComponent.createMany({
        data: input.components.map((item, index) => ({
          tenantId: user.tenantId,
          structureId: structure.id,
          componentId: item.componentId,
          amountOverride: item.amountOverride ?? null,
          percentageOverride: item.percentageOverride ?? null,
          sortOrder: item.sortOrder ?? index,
        })),
      });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "salary_structure.created",
        entityType: "SalaryStructure",
        entityId: structure.id,
        after: { name: structure.name, code: structure.code, status: structure.status, componentCount: input.components.length },
      });
      const details = await this.structureDetails(tx, user.tenantId, [structure.id]);
      return { ...structure, components: details.get(structure.id) ?? [] };
    });
  }

  async updateStructure(user: AuthUser, id: string, input: UpdateSalaryStructureDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const existing = await tx.salaryStructure.findUnique({ where: { id } });
      if (!existing || existing.tenantId !== user.tenantId) {
        throw notFound("SALARY_STRUCTURE_NOT_FOUND", "Salary structure not found");
      }
      if (input.code) {
        const code = input.code.toUpperCase();
        const duplicate = await tx.salaryStructure.findUnique({ where: { tenantId_code: { tenantId: user.tenantId, code } } });
        if (duplicate && duplicate.id !== id) {
          throw conflict("SALARY_STRUCTURE_CODE_TAKEN", "A salary structure with this code already exists");
        }
      }
      if (input.components) await this.validateStructureComponents(tx, user.tenantId, input.components);
      const updated = await tx.salaryStructure.update({
        where: { id },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.code !== undefined ? { code: input.code.toUpperCase() } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.status !== undefined ? { status: input.status } : {}),
        },
      });
      if (input.components) {
        await tx.salaryStructureComponent.deleteMany({ where: { structureId: id } });
        await tx.salaryStructureComponent.createMany({
          data: input.components.map((item, index) => ({
            tenantId: user.tenantId,
            structureId: id,
            componentId: item.componentId,
            amountOverride: item.amountOverride ?? null,
            percentageOverride: item.percentageOverride ?? null,
            sortOrder: item.sortOrder ?? index,
          })),
        });
      }
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "salary_structure.updated",
        entityType: "SalaryStructure",
        entityId: id,
        before: { name: existing.name, code: existing.code, status: existing.status },
        after: { name: updated.name, code: updated.code, status: updated.status },
      });
      const details = await this.structureDetails(tx, user.tenantId, [id]);
      return { ...updated, components: details.get(id) ?? [] };
    });
  }

  async deleteStructure(user: AuthUser, id: string) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const existing = await tx.salaryStructure.findUnique({ where: { id } });
      if (!existing || existing.tenantId !== user.tenantId) {
        throw notFound("SALARY_STRUCTURE_NOT_FOUND", "Salary structure not found");
      }
      const assignmentCount = await tx.employeeSalaryAssignment.count({ where: { structureId: id } });
      if (assignmentCount > 0) {
        throw conflict("SALARY_STRUCTURE_IN_USE", "Salary structure is referenced by employee salary assignments");
      }
      await tx.salaryStructureComponent.deleteMany({ where: { structureId: id } });
      await tx.salaryStructure.delete({ where: { id } });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "salary_structure.deleted",
        entityType: "SalaryStructure",
        entityId: id,
        before: { name: existing.name, code: existing.code },
      });
      return { deleted: true };
    });
  }

  private async assignmentEmployeeScope(tx: Prisma.TransactionClient, user: AuthUser): Promise<string[] | null> {
    if (
      user.permissions.includes("payroll:read_all") ||
      user.permissions.includes("payroll:manage") ||
      user.permissions.includes("payroll:approve") ||
      user.permissions.includes("payroll:finalize")
    ) {
      return null;
    }
    if (user.permissions.includes("payroll:read_self")) {
      return user.employeeId ? [user.employeeId] : [];
    }
    return [];
  }

  async listAssignments(user: AuthUser, query: PayrollListQueryDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const scope = await this.assignmentEmployeeScope(tx, user);
      if (scope !== null && scope.length === 0) return paginated([], 0, query.page ?? 1, query.pageSize ?? 20);
      const { skip, take, page, pageSize } = pageArgs(query);
      const and: Prisma.EmployeeSalaryAssignmentWhereInput[] = [{ tenantId: user.tenantId }];
      if (scope !== null) and.push({ employeeId: { in: scope } });
      if (query.employeeId) {
        if (scope !== null && !scope.includes(query.employeeId)) {
          throw forbidden("EMPLOYEE_OUT_OF_SCOPE", "Employee is outside your data scope");
        }
        and.push({ employeeId: query.employeeId });
      }
      if (query.status && ["ACTIVE", "ENDED", "CANCELLED"].includes(query.status)) {
        and.push({ status: query.status as never });
      }
      const where: Prisma.EmployeeSalaryAssignmentWhereInput = { AND: and };
      const [rows, total] = await Promise.all([
        tx.employeeSalaryAssignment.findMany({ where, orderBy: [{ effectiveFrom: "desc" }, { createdAt: "desc" }], skip, take }),
        tx.employeeSalaryAssignment.count({ where }),
      ]);
      const [employees, structures] = await Promise.all([
        rows.length
          ? tx.employee.findMany({
              where: { id: { in: [...new Set(rows.map((row) => row.employeeId))] } },
              select: { id: true, employeeNumber: true, firstName: true, lastName: true },
            })
          : [],
        rows.length
          ? tx.salaryStructure.findMany({
              where: { id: { in: [...new Set(rows.map((row) => row.structureId))] } },
              select: { id: true, name: true, code: true, status: true },
            })
          : [],
      ]);
      const employeeById = new Map(employees.map((item) => [item.id, item]));
      const structureById = new Map(structures.map((item) => [item.id, item]));
      return paginated(
        rows.map((row) => ({
          ...row,
          employee: employeeById.get(row.employeeId) ?? null,
          structure: structureById.get(row.structureId) ?? null,
        })),
        total,
        page,
        pageSize,
      );
    });
  }

  private async ensureNoAssignmentOverlap(
    tx: Prisma.TransactionClient,
    tenantId: string,
    employeeId: string,
    effectiveFrom: Date,
    effectiveTo: Date | null,
    excludeId?: string,
  ): Promise<void> {
    const overlap = await tx.employeeSalaryAssignment.findFirst({
      where: {
        tenantId,
        employeeId,
        status: "ACTIVE",
        ...(excludeId ? { id: { not: excludeId } } : {}),
        effectiveFrom: { lte: effectiveTo ?? new Date("9999-12-31T00:00:00.000Z") },
        OR: [{ effectiveTo: null }, { effectiveTo: { gte: effectiveFrom } }],
      },
    });
    if (overlap) throw conflict("SALARY_ASSIGNMENT_OVERLAP", "An active salary assignment already covers these effective dates");
  }

  async createAssignment(user: AuthUser, input: CreateSalaryAssignmentDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const employee = await tx.employee.findUnique({ where: { id: input.employeeId } });
      if (!employee || employee.tenantId !== user.tenantId || employee.deletedAt) {
        throw badRequest("INVALID_EMPLOYEE", "Employee not found");
      }
      if (employee.status === "DRAFT" || employee.status === "TERMINATED") {
        throw badRequest("EMPLOYEE_NOT_ACTIVE", "Salary cannot be assigned to an inactive employee");
      }
      const structure = await tx.salaryStructure.findUnique({ where: { id: input.structureId } });
      if (!structure || structure.tenantId !== user.tenantId) throw badRequest("INVALID_STRUCTURE", "Salary structure not found");
      if (structure.status !== "ACTIVE") throw badRequest("STRUCTURE_NOT_ACTIVE", "Salary structure must be ACTIVE");
      if (dec(input.baseSalary).lte(0)) throw badRequest("INVALID_BASE_SALARY", "baseSalary must be greater than zero");
      const effectiveFrom = parseDateOnly(input.effectiveFrom);
      const effectiveTo = input.effectiveTo ? parseDateOnly(input.effectiveTo) : null;
      if (effectiveTo && effectiveTo.getTime() < effectiveFrom.getTime()) throw badRequest("INVALID_DATE_RANGE", "effectiveTo must be on or after effectiveFrom");
      await this.ensureNoAssignmentOverlap(tx, user.tenantId, input.employeeId, effectiveFrom, effectiveTo);
      const assignment = await tx.employeeSalaryAssignment.create({
        data: {
          tenantId: user.tenantId,
          employeeId: input.employeeId,
          structureId: input.structureId,
          baseSalary: input.baseSalary,
          currency: input.currency.toUpperCase(),
          effectiveFrom,
          effectiveTo,
          status: "ACTIVE",
          createdByUserId: user.userId,
        },
      });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "salary_assignment.created",
        entityType: "EmployeeSalaryAssignment",
        entityId: assignment.id,
        after: {
          employeeId: assignment.employeeId,
          structureId: assignment.structureId,
          baseSalary: assignment.baseSalary.toString(),
          currency: assignment.currency,
          effectiveFrom: input.effectiveFrom,
          effectiveTo: input.effectiveTo ?? null,
        },
      });
      return assignment;
    });
  }

  async updateAssignment(user: AuthUser, id: string, input: UpdateSalaryAssignmentDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const existing = await tx.employeeSalaryAssignment.findUnique({ where: { id } });
      if (!existing || existing.tenantId !== user.tenantId) {
        throw notFound("SALARY_ASSIGNMENT_NOT_FOUND", "Salary assignment not found");
      }
      if (existing.status !== "ACTIVE") throw conflict("SALARY_ASSIGNMENT_INACTIVE", "Only ACTIVE salary assignments can be updated");
      if (input.employeeId && input.employeeId !== existing.employeeId) {
        throw badRequest("EMPLOYEE_IMMUTABLE", "employeeId cannot be changed on an existing assignment");
      }
      if (input.structureId) {
        const structure = await tx.salaryStructure.findUnique({ where: { id: input.structureId } });
        if (!structure || structure.tenantId !== user.tenantId) throw badRequest("INVALID_STRUCTURE", "Salary structure not found");
        if (structure.status !== "ACTIVE") throw badRequest("STRUCTURE_NOT_ACTIVE", "Salary structure must be ACTIVE");
      }
      if (input.baseSalary !== undefined && dec(input.baseSalary).lte(0)) {
        throw badRequest("INVALID_BASE_SALARY", "baseSalary must be greater than zero");
      }
      const effectiveFrom = input.effectiveFrom ? parseDateOnly(input.effectiveFrom) : existing.effectiveFrom;
      const effectiveTo =
        input.effectiveTo !== undefined ? (input.effectiveTo ? parseDateOnly(input.effectiveTo) : null) : existing.effectiveTo;
      if (effectiveTo && effectiveTo.getTime() < effectiveFrom.getTime()) throw badRequest("INVALID_DATE_RANGE", "effectiveTo must be on or after effectiveFrom");
      await this.ensureNoAssignmentOverlap(tx, user.tenantId, existing.employeeId, effectiveFrom, effectiveTo, id);
      const updated = await tx.employeeSalaryAssignment.update({
        where: { id },
        data: {
          ...(input.structureId !== undefined ? { structureId: input.structureId } : {}),
          ...(input.baseSalary !== undefined ? { baseSalary: input.baseSalary } : {}),
          ...(input.currency !== undefined ? { currency: input.currency.toUpperCase() } : {}),
          ...(input.effectiveFrom !== undefined ? { effectiveFrom } : {}),
          ...(input.effectiveTo !== undefined ? { effectiveTo } : {}),
        },
      });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "salary_assignment.updated",
        entityType: "EmployeeSalaryAssignment",
        entityId: id,
        before: {
          structureId: existing.structureId,
          baseSalary: existing.baseSalary.toString(),
          effectiveFrom: existing.effectiveFrom.toISOString().slice(0, 10),
          effectiveTo: existing.effectiveTo ? existing.effectiveTo.toISOString().slice(0, 10) : null,
        },
        after: {
          structureId: updated.structureId,
          baseSalary: updated.baseSalary.toString(),
          effectiveFrom: updated.effectiveFrom.toISOString().slice(0, 10),
          effectiveTo: updated.effectiveTo ? updated.effectiveTo.toISOString().slice(0, 10) : null,
        },
      });
      return updated;
    });
  }

  async cancelAssignment(user: AuthUser, id: string) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const existing = await tx.employeeSalaryAssignment.findUnique({ where: { id } });
      if (!existing || existing.tenantId !== user.tenantId) {
        throw notFound("SALARY_ASSIGNMENT_NOT_FOUND", "Salary assignment not found");
      }
      if (existing.status !== "ACTIVE") throw conflict("SALARY_ASSIGNMENT_INACTIVE", "Only ACTIVE salary assignments can be cancelled");
      const updated = await tx.employeeSalaryAssignment.update({ where: { id }, data: { status: "CANCELLED" } });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "salary_assignment.cancelled",
        entityType: "EmployeeSalaryAssignment",
        entityId: id,
        before: { status: existing.status },
        after: { status: updated.status },
      });
      return updated;
    });
  }

  async listPeriods(user: AuthUser, query: PayrollListQueryDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const { skip, take, page, pageSize } = pageArgs(query);
      const where: Prisma.PayrollPeriodWhereInput = {
        tenantId: user.tenantId,
        ...(query.status && ["OPEN", "CLOSED"].includes(query.status) ? { status: query.status as never } : {}),
      };
      const [rows, total] = await Promise.all([
        tx.payrollPeriod.findMany({ where, orderBy: [{ year: "desc" }, { month: "desc" }], skip, take }),
        tx.payrollPeriod.count({ where }),
      ]);
      return paginated(rows, total, page, pageSize);
    });
  }

  async createPeriod(user: AuthUser, input: CreatePayrollPeriodDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const existing = await tx.payrollPeriod.findUnique({
        where: { tenantId_year_month: { tenantId: user.tenantId, year: input.year, month: input.month } },
      });
      if (existing) throw conflict("PAYROLL_PERIOD_EXISTS", "A payroll period already exists for this year and month");
      const startDate = parseDateOnly(input.startDate);
      const endDate = parseDateOnly(input.endDate);
      const payDate = parseDateOnly(input.payDate);
      if (endDate.getTime() < startDate.getTime()) throw badRequest("INVALID_DATE_RANGE", "endDate must be on or after startDate");
      if (payDate.getTime() < endDate.getTime()) throw badRequest("INVALID_PAY_DATE", "payDate must be on or after endDate");
      const period = await tx.payrollPeriod.create({
        data: {
          tenantId: user.tenantId,
          year: input.year,
          month: input.month,
          startDate,
          endDate,
          payDate,
          status: "OPEN",
        },
      });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "payroll_period.created",
        entityType: "PayrollPeriod",
        entityId: period.id,
        after: { year: period.year, month: period.month, startDate: input.startDate, endDate: input.endDate, payDate: input.payDate },
      });
      return period;
    });
  }

  async closePeriod(user: AuthUser, id: string) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const period = await tx.payrollPeriod.findUnique({ where: { id } });
      if (!period || period.tenantId !== user.tenantId) throw notFound("PAYROLL_PERIOD_NOT_FOUND", "Payroll period not found");
      if (period.status !== "OPEN") throw conflict("PAYROLL_PERIOD_CLOSED", "Payroll period is already closed");
      const activeRuns = await tx.payrollRun.count({
        where: { tenantId: user.tenantId, periodId: id, status: { in: [...ACTIVE_RUN_STATUSES] as never[] } },
      });
      if (activeRuns > 0) {
        throw conflict("PAYROLL_PERIOD_HAS_ACTIVE_RUNS", "Close or finalize all active payroll runs before closing the period");
      }
      const updated = await tx.payrollPeriod.update({ where: { id }, data: { status: "CLOSED" } });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "payroll_period.closed",
        entityType: "PayrollPeriod",
        entityId: id,
        before: { status: period.status },
        after: { status: updated.status },
      });
      return updated;
    });
  }

  private async runDetails(tx: Prisma.TransactionClient, tenantId: string, runId: string) {
    const run = await tx.payrollRun.findUnique({ where: { id: runId } });
    if (!run || run.tenantId !== tenantId) throw notFound("PAYROLL_RUN_NOT_FOUND", "Payroll run not found");
    const [period, runEmployees, adjustments, payslips] = await Promise.all([
      tx.payrollPeriod.findUnique({ where: { id: run.periodId } }),
      tx.payrollRunEmployee.findMany({ where: { payrollRunId: runId }, orderBy: { createdAt: "asc" } }),
      tx.payrollAdjustment.findMany({ where: { payrollRunId: runId }, orderBy: { createdAt: "asc" } }),
      tx.payslip.findMany({ where: { payrollRunId: runId }, orderBy: { createdAt: "asc" } }),
    ]);
    const employeeIds = [
      ...new Set([
        ...runEmployees.map((item) => item.employeeId),
        ...adjustments.map((item) => item.employeeId),
      ]),
    ];
    const [employees, componentIds] = await Promise.all([
      employeeIds.length
        ? tx.employee.findMany({
            where: { id: { in: employeeIds } },
            select: { id: true, employeeNumber: true, firstName: true, lastName: true, email: true },
          })
        : [],
      [...new Set(adjustments.map((item) => item.componentId).filter((value): value is string => Boolean(value)))],
    ]);
    const components = componentIds.length
      ? await tx.salaryComponent.findMany({
          where: { id: { in: componentIds } },
          select: { id: true, name: true, code: true, type: true },
        })
      : [];
    const employeeById = new Map(employees.map((item) => [item.id, item]));
    const componentById = new Map(components.map((item) => [item.id, item]));
    return {
      ...run,
      totalGross: moneyString(run.totalGross),
      totalDeductions: moneyString(run.totalDeductions),
      totalNet: moneyString(run.totalNet),
      totalEmployerCost: moneyString(run.totalEmployerCost),
      period: period ?? null,
      employees: runEmployees.map((item) => ({
        ...item,
        baseSalary: moneyString(item.baseSalary),
        grossPay: moneyString(item.grossPay),
        totalDeductions: moneyString(item.totalDeductions),
        netPay: moneyString(item.netPay),
        employerCost: moneyString(item.employerCost),
        employee: employeeById.get(item.employeeId) ?? null,
      })),
      adjustments: adjustments.map((item) => ({
        ...item,
        amount: moneyString(item.amount),
        employee: employeeById.get(item.employeeId) ?? null,
        component: item.componentId ? componentById.get(item.componentId) ?? null : null,
      })),
      payslips: payslips.map((item) => ({
        ...item,
        grossPay: moneyString(item.grossPay),
        totalDeductions: moneyString(item.totalDeductions),
        netPay: moneyString(item.netPay),
      })),
    };
  }

  async listRuns(user: AuthUser, query: PayrollListQueryDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const { skip, take, page, pageSize } = pageArgs(query);
      const where: Prisma.PayrollRunWhereInput = {
        tenantId: user.tenantId,
        ...(query.status ? { status: query.status as never } : {}),
        ...(query.periodId ? { periodId: query.periodId } : {}),
        ...(query.search ? { name: { contains: query.search, mode: "insensitive" } } : {}),
      };
      const [rows, total] = await Promise.all([
        tx.payrollRun.findMany({ where, orderBy: { createdAt: "desc" }, skip, take }),
        tx.payrollRun.count({ where }),
      ]);
      const periods = rows.length
        ? await tx.payrollPeriod.findMany({ where: { id: { in: [...new Set(rows.map((row) => row.periodId))] } } })
        : [];
      const periodById = new Map(periods.map((period) => [period.id, period]));
      return paginated(
        rows.map((row) => ({
          ...row,
          totalGross: moneyString(row.totalGross),
          totalDeductions: moneyString(row.totalDeductions),
          totalNet: moneyString(row.totalNet),
          totalEmployerCost: moneyString(row.totalEmployerCost),
          period: periodById.get(row.periodId) ?? null,
        })),
        total,
        page,
        pageSize,
      );
    });
  }

  async getRun(user: AuthUser, id: string) {
    return this.tenantPrisma.run(user.tenantId, (tx) => this.runDetails(tx, user.tenantId, id));
  }

  async createRun(user: AuthUser, input: CreatePayrollRunDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const period = await tx.payrollPeriod.findUnique({ where: { id: input.periodId } });
      if (!period || period.tenantId !== user.tenantId) throw badRequest("INVALID_PERIOD", "Payroll period not found");
      if (period.status !== "OPEN") throw conflict("PAYROLL_PERIOD_CLOSED", "Payroll period is closed");
      const active = await tx.payrollRun.findFirst({
        where: { tenantId: user.tenantId, periodId: input.periodId, status: { in: [...ACTIVE_RUN_STATUSES] as never[] } },
      });
      if (active) throw conflict("PAYROLL_RUN_EXISTS", "An active payroll run already exists for this period");
      const rules = await this.loadRules(tx, user.tenantId);
      const now = new Date();
      const run = await tx.payrollRun.create({
        data: {
          tenantId: user.tenantId,
          periodId: input.periodId,
          name: input.name ?? `Payroll ${period.year}-${String(period.month).padStart(2, "0")}`,
          status: "DRAFT",
          preparedByUserId: user.userId,
          currency: rules.currency,
          ruleSnapshot: {
            rules,
            version: rules.version,
            ruleHash: sha256Hex(canonicalize(rules)),
            capturedAt: now.toISOString(),
          } as unknown as Prisma.InputJsonValue,
        },
      });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "payroll_run.created",
        entityType: "PayrollRun",
        entityId: run.id,
        after: { periodId: run.periodId, name: run.name, status: run.status, preparedByUserId: run.preparedByUserId },
      });
      return run;
    });
  }

  private isHoliday(
    holidays: { date: Date; locationId: string | null; recurring: boolean }[],
    employeeLocationId: string | null,
    date: Date,
  ): boolean {
    for (const holiday of holidays) {
      if (holiday.locationId && holiday.locationId !== employeeLocationId) continue;
      if (holiday.recurring) {
        if (holiday.date.getUTCMonth() === date.getUTCMonth() && holiday.date.getUTCDate() === date.getUTCDate()) return true;
      } else if (holiday.date.getTime() === date.getTime()) {
        return true;
      }
    }
    return false;
  }

  private async calculateRunInTransaction(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    runId: string,
  ) {
    const run = await tx.payrollRun.findUnique({ where: { id: runId } });
    if (!run || run.tenantId !== user.tenantId) throw notFound("PAYROLL_RUN_NOT_FOUND", "Payroll run not found");
    if (!CALCULABLE_RUN_STATUSES.includes(run.status)) {
      throw conflict("PAYROLL_RUN_NOT_CALCULABLE", `Payroll run in status ${run.status} cannot be calculated`);
    }
    const period = await tx.payrollPeriod.findUnique({ where: { id: run.periodId } });
    if (!period || period.tenantId !== user.tenantId) throw badRequest("INVALID_PERIOD", "Payroll period not found");
    if (period.status !== "OPEN") throw conflict("PAYROLL_PERIOD_CLOSED", "Payroll period is closed");
    const guard = await tx.payrollRun.updateMany({
      where: { id: runId, tenantId: user.tenantId, status: { in: [...CALCULABLE_RUN_STATUSES] as never[] } },
      data: { status: "CALCULATING", failureReason: null },
    });
    if (guard.count === 0) throw conflict("PAYROLL_RUN_NOT_CALCULABLE", "Payroll run could not be locked for calculation");
    const rules = await this.loadRules(tx, user.tenantId);
    const now = new Date();
    const assignments = await tx.employeeSalaryAssignment.findMany({
      where: {
        tenantId: user.tenantId,
        status: "ACTIVE",
        effectiveFrom: { lte: period.endDate },
        OR: [{ effectiveTo: null }, { effectiveTo: { gte: period.startDate } }],
      },
      orderBy: [{ employeeId: "asc" }, { effectiveFrom: "desc" }],
    });
    const seenEmployees = new Set<string>();
    const eligibleAssignments = assignments.filter((assignment) => {
      if (seenEmployees.has(assignment.employeeId)) return false;
      seenEmployees.add(assignment.employeeId);
      return true;
    });
    const employeeIds = eligibleAssignments.map((assignment) => assignment.employeeId);
    const employees = employeeIds.length
      ? await tx.employee.findMany({ where: { tenantId: user.tenantId, id: { in: employeeIds }, deletedAt: null } })
      : [];
    const employeeById = new Map(employees.map((employee) => [employee.id, employee]));
    const structureIds = [...new Set(eligibleAssignments.map((assignment) => assignment.structureId))];
    const links = structureIds.length
      ? await tx.salaryStructureComponent.findMany({
          where: { tenantId: user.tenantId, structureId: { in: structureIds } },
          orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
        })
      : [];
    const componentIds = [...new Set(links.map((link) => link.componentId))];
    const components = componentIds.length
      ? await tx.salaryComponent.findMany({ where: { tenantId: user.tenantId, id: { in: componentIds } } })
      : [];
    const componentById = new Map(components.map((component) => [component.id, component]));
    const linksByStructure = new Map<string, typeof links>();
    for (const link of links) {
      const list = linksByStructure.get(link.structureId) ?? [];
      list.push(link);
      linksByStructure.set(link.structureId, list);
    }
    const holidays = await tx.holiday.findMany({ where: { tenantId: user.tenantId } });
    const defaultSchedule = await tx.workSchedule.findFirst({ where: { tenantId: user.tenantId, isDefault: true } });
    const unpaidCodes = rules.unpaidLeaveTypeCodes.map((code) => code.toUpperCase());
    const unpaidTypes = unpaidCodes.length
      ? await tx.leaveType.findMany({ where: { tenantId: user.tenantId, code: { in: unpaidCodes } }, select: { id: true } })
      : [];
    const unpaidTypeIds = unpaidTypes.map((type) => type.id);
    const adjustments = await tx.payrollAdjustment.findMany({ where: { payrollRunId: runId, tenantId: user.tenantId } });
    const adjustmentComponentIds = [
      ...new Set(adjustments.map((item) => item.componentId).filter((value): value is string => Boolean(value))),
    ];
    const adjustmentComponents = adjustmentComponentIds.length
      ? await tx.salaryComponent.findMany({ where: { tenantId: user.tenantId, id: { in: adjustmentComponentIds } } })
      : [];
    const adjustmentComponentById = new Map(adjustmentComponents.map((component) => [component.id, component]));

    await tx.payrollRunLine.deleteMany({ where: { tenantId: user.tenantId, payrollRunId: runId } });
    await tx.payrollRunEmployee.deleteMany({ where: { tenantId: user.tenantId, payrollRunId: runId } });

    let totalGross = new Prisma.Decimal(0);
    let totalDeductions = new Prisma.Decimal(0);
    let totalNet = new Prisma.Decimal(0);
    let totalEmployerCost = new Prisma.Decimal(0);
    let processed = 0;

    for (const assignment of eligibleAssignments) {
      const employee = employeeById.get(assignment.employeeId);
      if (!employee) continue;
      if (employee.hireDate > period.endDate) continue;
      if (employee.terminationDate && employee.terminationDate < period.startDate) continue;
      const schedule = employee.workScheduleId
        ? await tx.workSchedule.findUnique({ where: { id: employee.workScheduleId } })
        : defaultSchedule;
      const scheduleDays = schedule
        ? await tx.workScheduleDay.findMany({ where: { scheduleId: schedule.id } })
        : [];
      const scheduleByDay = new Map(scheduleDays.map((day) => [day.dayOfWeek, day]));
      const periodDates = eachDate(period.startDate, period.endDate);
      const workingDates = periodDates.filter((date) => {
        if (this.isHoliday(holidays, employee.locationId, date)) return false;
        if (scheduleDays.length > 0) return Boolean(scheduleByDay.get(date.getUTCDay())?.isWorkingDay);
        return ![0, 6].includes(date.getUTCDay());
      });
      const activeWorkingDates = workingDates.filter((date) => {
        if (date < employee.hireDate) return false;
        if (employee.terminationDate && date > employee.terminationDate) return false;
        return true;
      });
      let unpaidLeaveDays = 0;
      if (unpaidTypeIds.length > 0) {
        const leaveRequests = await tx.leaveRequest.findMany({
          where: {
            tenantId: user.tenantId,
            employeeId: employee.id,
            status: "APPROVED",
            leaveTypeId: { in: unpaidTypeIds },
            startDate: { lte: period.endDate },
            endDate: { gte: period.startDate },
          },
          select: { id: true },
        });
        if (leaveRequests.length > 0) {
          const leaveDays = await tx.leaveRequestDay.findMany({
            where: {
              tenantId: user.tenantId,
              leaveRequestId: { in: leaveRequests.map((request) => request.id) },
              date: { gte: period.startDate, lte: period.endDate },
            },
            select: { days: true },
          });
          unpaidLeaveDays = Math.min(activeWorkingDates.length, leaveDays.reduce((sum, day) => sum + num(day.days), 0));
        }
      }
      const payableDays = Math.max(0, activeWorkingDates.length - unpaidLeaveDays);
      const attendanceSummaries = await tx.attendanceDailySummary.findMany({
        where: { tenantId: user.tenantId, employeeId: employee.id, date: { gte: period.startDate, lte: period.endDate } },
        select: { overtimeMinutes: true },
      });
      const overtimeMinutes = attendanceSummaries.reduce((sum, summary) => sum + summary.overtimeMinutes, 0);
      const inputComponents: PayrollComponentInput[] = (linksByStructure.get(assignment.structureId) ?? [])
        .map((link) => {
          const component = componentById.get(link.componentId);
          if (!component || !component.isActive) return null;
          return {
            componentId: component.id,
            code: component.code,
            name: component.name,
            type: component.type as CalcComponentType,
            calculationType: component.calculationType as CalcCalculationType,
            amount: (link.amountOverride ?? component.defaultAmount).toString(),
            percentage: (link.percentageOverride ?? component.defaultPercentage).toString(),
            taxable: component.taxable,
            pensionable: component.pensionable,
            sortOrder: link.sortOrder !== 0 ? link.sortOrder : component.sortOrder,
          };
        })
        .filter((item): item is PayrollComponentInput => item !== null);
      const inputAdjustments: PayrollAdjustmentInput[] = adjustments
        .filter((item) => item.employeeId === employee.id)
        .map((item) => {
          const component = item.componentId ? adjustmentComponentById.get(item.componentId) : undefined;
          return {
            adjustmentId: item.id,
            componentId: item.componentId,
            description: item.description,
            kind: item.kind,
            amount: item.amount.toString(),
            taxable: component ? component.taxable : true,
            pensionable: component ? component.pensionable : false,
          };
        });
      const standardHours = Number((workingDates.length * rules.proration.hoursPerDay).toFixed(4));
      const calculationInput: PayrollEmployeeCalculationInput = {
        employeeId: employee.id,
        baseSalary: assignment.baseSalary.toString(),
        currency: assignment.currency || rules.currency,
        components: inputComponents,
        adjustments: inputAdjustments,
        inputs: {
          totalWorkingDays: workingDates.length,
          activeWorkingDays: activeWorkingDates.length,
          unpaidLeaveDays,
          payableDays,
          overtimeMinutes,
          standardHours,
        },
      };
      const result = calculateEmployeePay(calculationInput, rules);
      const runEmployee = await tx.payrollRunEmployee.create({
        data: {
          tenantId: user.tenantId,
          payrollRunId: runId,
          employeeId: employee.id,
          baseSalary: assignment.baseSalary,
          grossPay: result.grossPay,
          totalDeductions: result.totalDeductions,
          netPay: result.netPay,
          employerCost: result.employerCost,
          currency: assignment.currency || rules.currency,
          status: "CALCULATED",
          breakdown: {
            ruleVersion: rules.version,
            structureId: assignment.structureId,
            assignmentId: assignment.id,
            inputs: calculationInput.inputs,
            components: inputComponents,
            adjustments: inputAdjustments,
            summary: {
              baseSalaryProrated: result.baseSalaryProrated,
              prorationFactor: result.prorationFactor,
              taxableIncome: result.taxableIncome,
              taxAmount: result.taxAmount,
              pensionEmployee: result.pensionEmployee,
              pensionEmployer: result.pensionEmployer,
              grossPay: result.grossPay,
              totalDeductions: result.totalDeductions,
              netPay: result.netPay,
              employerCost: result.employerCost,
            },
          } as unknown as Prisma.InputJsonValue,
        },
      });
      if (result.lines.length > 0) {
        await tx.payrollRunLine.createMany({
          data: result.lines.map((line) => ({
            tenantId: user.tenantId,
            payrollRunId: runId,
            runEmployeeId: runEmployee.id,
            componentId: line.componentId,
            description: line.description,
            type: line.type as never,
            calculationType: line.calculationType as never,
            quantity: line.quantity,
            rate: line.rate,
            amount: line.amount,
            taxable: line.taxable,
            employerContribution: line.employerContribution,
            sortOrder: line.sortOrder,
          })),
        });
      }
      totalGross = totalGross.plus(result.grossPay);
      totalDeductions = totalDeductions.plus(result.totalDeductions);
      totalNet = totalNet.plus(result.netPay);
      totalEmployerCost = totalEmployerCost.plus(result.employerCost);
      processed += 1;
    }

    const ruleSnapshot = {
      rules,
      version: rules.version,
      ruleHash: sha256Hex(canonicalize(rules)),
      capturedAt: now.toISOString(),
    };
    await tx.payrollRun.update({
      where: { id: runId },
      data: {
        status: "CALCULATED",
        calculatedAt: now,
        failureReason: null,
        currency: rules.currency,
        totalGross: moneyString(totalGross),
        totalDeductions: moneyString(totalDeductions),
        totalNet: moneyString(totalNet),
        totalEmployerCost: moneyString(totalEmployerCost),
        ruleSnapshot: ruleSnapshot as unknown as Prisma.InputJsonValue,
      },
    });
    await this.audit.record(tx, {
      tenantId: user.tenantId,
      action: "payroll_run.calculated",
      entityType: "PayrollRun",
      entityId: runId,
      after: {
        status: "CALCULATED",
        employeeCount: processed,
        totalGross: moneyString(totalGross),
        totalDeductions: moneyString(totalDeductions),
        totalNet: moneyString(totalNet),
        ruleVersion: rules.version,
      },
    });
    await this.outbox.emit(tx, {
      tenantId: user.tenantId,
      aggregateType: "PayrollRun",
      aggregateId: runId,
      eventType: "payroll.calculated",
      payload: {
        payrollRunId: runId,
        periodId: period.id,
        employeeCount: processed,
        totalNet: moneyString(totalNet),
        ruleVersion: rules.version,
      },
    });
    return this.runDetails(tx, user.tenantId, runId);
  }

  async calculateRun(user: AuthUser, id: string) {
    let started = false;
    try {
      return await this.tenantPrisma.run(user.tenantId, async (tx) => {
        const existing = await tx.payrollRun.findUnique({ where: { id } });
        if (!existing || existing.tenantId !== user.tenantId) throw notFound("PAYROLL_RUN_NOT_FOUND", "Payroll run not found");
        if (!CALCULABLE_RUN_STATUSES.includes(existing.status)) {
          throw conflict("PAYROLL_RUN_NOT_CALCULABLE", `Payroll run in status ${existing.status} cannot be calculated`);
        }
        started = true;
        return this.calculateRunInTransaction(tx, user, id);
      });
    } catch (error) {
      if (started && !(error instanceof HttpException)) {
        const message = error instanceof Error ? error.message.slice(0, 500) : "Payroll calculation failed";
        await this.tenantPrisma
          .run(user.tenantId, async (tx) => {
            await tx.payrollRun.updateMany({
              where: { id, tenantId: user.tenantId, status: { in: ["DRAFT", "CALCULATED", "FAILED"] } },
              data: { status: "FAILED", failureReason: message },
            });
          })
          .catch(() => undefined);
        throw error;
      }
      throw error;
    }
  }

  async submitRun(user: AuthUser, id: string, body?: PayrollRunDecisionDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const run = await tx.payrollRun.findUnique({ where: { id } });
      if (!run || run.tenantId !== user.tenantId) throw notFound("PAYROLL_RUN_NOT_FOUND", "Payroll run not found");
      if (run.status !== "CALCULATED") throw conflict("PAYROLL_RUN_NOT_CALCULATED", "Only CALCULATED runs can be submitted for approval");
      const updated = await tx.payrollRun.update({ where: { id }, data: { status: "PENDING_APPROVAL" } });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "payroll_run.submitted",
        entityType: "PayrollRun",
        entityId: id,
        before: { status: run.status },
        after: { status: updated.status },
        metadata: { note: body?.note ?? null },
      });
      await this.outbox.emit(tx, {
        tenantId: user.tenantId,
        aggregateType: "PayrollRun",
        aggregateId: id,
        eventType: "payroll.submitted",
        payload: { payrollRunId: id, periodId: run.periodId, totalNet: run.totalNet.toString() },
      });
      return updated;
    });
  }

  async approveRun(user: AuthUser, id: string, body?: PayrollRunDecisionDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const run = await tx.payrollRun.findUnique({ where: { id } });
      if (!run || run.tenantId !== user.tenantId) throw notFound("PAYROLL_RUN_NOT_FOUND", "Payroll run not found");
      if (run.status !== "PENDING_APPROVAL") {
        throw conflict("PAYROLL_RUN_NOT_PENDING_APPROVAL", "Payroll run must be PENDING_APPROVAL before approval");
      }
      if (run.preparedByUserId === user.userId) {
        throw forbidden("SEPARATION_OF_DUTIES", "The payroll preparer cannot approve the same payroll run");
      }
      const now = new Date();
      const updated = await tx.payrollRun.update({
        where: { id },
        data: { status: "APPROVED", approvedByUserId: user.userId, approvedAt: now },
      });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "payroll_run.approved",
        entityType: "PayrollRun",
        entityId: id,
        before: { status: run.status },
        after: { status: updated.status, approvedByUserId: user.userId },
        metadata: { note: body?.note ?? null },
      });
      await this.outbox.emit(tx, {
        tenantId: user.tenantId,
        aggregateType: "PayrollRun",
        aggregateId: id,
        eventType: "payroll.approved",
        payload: { payrollRunId: id, approvedByUserId: user.userId, totalNet: run.totalNet.toString() },
      });
      return updated;
    });
  }

  async finalizeRun(user: AuthUser, id: string, body?: PayrollRunDecisionDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const run = await tx.payrollRun.findUnique({ where: { id } });
      if (!run || run.tenantId !== user.tenantId) throw notFound("PAYROLL_RUN_NOT_FOUND", "Payroll run not found");
      if (run.status !== "APPROVED") {
        throw conflict("PAYROLL_RUN_NOT_APPROVED", "Payroll run must be APPROVED before finalization");
      }
      if (run.approvedByUserId && run.approvedByUserId === user.userId) {
        throw forbidden("SEPARATION_OF_DUTIES", "The payroll approver cannot finalize the same payroll run");
      }
      if (run.preparedByUserId === user.userId && run.approvedByUserId === null) {
        throw forbidden("SEPARATION_OF_DUTIES", "The payroll preparer cannot finalize an unapproved run");
      }
      const period = await tx.payrollPeriod.findUnique({ where: { id: run.periodId } });
      if (!period || period.tenantId !== user.tenantId) throw badRequest("INVALID_PERIOD", "Payroll period not found");
      const snapshot = (run.ruleSnapshot ?? {}) as Record<string, unknown>;
      const rules = this.normalizeRules(snapshot.rules ?? snapshot);
      const runEmployees = await tx.payrollRunEmployee.findMany({
        where: { payrollRunId: id },
        orderBy: { createdAt: "asc" },
      });
      if (runEmployees.length === 0) {
        throw badRequest("PAYROLL_RUN_EMPTY", "Cannot finalize a payroll run with no calculated employees");
      }
      const employeeIds = runEmployees.map((item) => item.employeeId);
      const employees = await tx.employee.findMany({ where: { tenantId: user.tenantId, id: { in: employeeIds } } });
      const employeeById = new Map(employees.map((employee) => [employee.id, employee]));
      const runEmployeeIds = runEmployees.map((item) => item.id);
      const [allLines, adjustments] = await Promise.all([
        tx.payrollRunLine.findMany({ where: { runEmployeeId: { in: runEmployeeIds } }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] }),
        tx.payrollAdjustment.findMany({ where: { payrollRunId: id }, orderBy: { createdAt: "asc" } }),
      ]);
      const linesByEmployee = new Map<string, typeof allLines>();
      for (const line of allLines) {
        const list = linesByEmployee.get(line.runEmployeeId) ?? [];
        list.push(line);
        linesByEmployee.set(line.runEmployeeId, list);
      }
      const monthlyKey = `${period.year}-${String(period.month).padStart(2, "0")}`;
      const now = new Date();
      let issued = 0;
      for (const runEmployee of runEmployees) {
        const employee = employeeById.get(runEmployee.employeeId);
        if (!employee) continue;
        const lines = linesByEmployee.get(runEmployee.id) ?? [];
        const payslipNumber = await this.sequences.next(
          tx,
          user.tenantId,
          `payslip:${monthlyKey}`,
          `PS-${period.year}${String(period.month).padStart(2, "0")}-`,
          4,
        );
        const employeeAdjustments = adjustments.filter((item) => item.employeeId === runEmployee.employeeId);
        const payslipSnapshot = {
          employee: {
            id: employee.id,
            employeeNumber: employee.employeeNumber,
            firstName: employee.firstName,
            lastName: employee.lastName,
            email: employee.email,
            departmentId: employee.departmentId,
            positionId: employee.positionId,
            locationId: employee.locationId,
            employmentType: employee.employmentType,
            hireDate: employee.hireDate.toISOString().slice(0, 10),
          },
          assignment: {
            baseSalary: moneyString(runEmployee.baseSalary),
            currency: runEmployee.currency,
          },
          period: {
            id: period.id,
            year: period.year,
            month: period.month,
            startDate: period.startDate.toISOString().slice(0, 10),
            endDate: period.endDate.toISOString().slice(0, 10),
            payDate: period.payDate.toISOString().slice(0, 10),
          },
          run: { id: run.id, name: run.name, ruleVersion: rules.version },
          rules,
          breakdown: runEmployee.breakdown,
          adjustments: employeeAdjustments.map((item) => ({
            id: item.id,
            description: item.description,
            kind: item.kind,
            amount: moneyString(item.amount),
            reason: item.reason,
          })),
          lines: lines.map((line) => ({
            componentId: line.componentId,
            description: line.description,
            type: line.type,
            calculationType: line.calculationType,
            quantity: line.quantity?.toString() ?? null,
            rate: line.rate?.toString() ?? null,
            amount: moneyString(line.amount),
            taxable: line.taxable,
            employerContribution: line.employerContribution,
            sortOrder: line.sortOrder,
          })),
          totals: {
            grossPay: moneyString(runEmployee.grossPay),
            totalDeductions: moneyString(runEmployee.totalDeductions),
            netPay: moneyString(runEmployee.netPay),
            employerCost: moneyString(runEmployee.employerCost),
          },
          generatedAt: now.toISOString(),
        };
        await tx.payslip.create({
          data: {
            tenantId: user.tenantId,
            payrollRunId: id,
            runEmployeeId: runEmployee.id,
            employeeId: runEmployee.employeeId,
            payslipNumber,
            periodStart: period.startDate,
            periodEnd: period.endDate,
            payDate: period.payDate,
            grossPay: runEmployee.grossPay,
            totalDeductions: runEmployee.totalDeductions,
            netPay: runEmployee.netPay,
            currency: runEmployee.currency,
            snapshot: payslipSnapshot as unknown as Prisma.InputJsonValue,
            issuedAt: now,
          },
        });
        issued += 1;
      }
      const updated = await tx.payrollRun.update({
        where: { id },
        data: {
          status: "FINALIZED",
          finalizedByUserId: user.userId,
          finalizedAt: now,
          failureReason: null,
        },
      });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "payroll_run.finalized",
        entityType: "PayrollRun",
        entityId: id,
        before: { status: run.status },
        after: {
          status: updated.status,
          finalizedByUserId: user.userId,
          payslipsIssued: issued,
          totalNet: run.totalNet.toString(),
        },
        metadata: { note: body?.note ?? null },
      });
      await this.outbox.emit(tx, {
        tenantId: user.tenantId,
        aggregateType: "PayrollRun",
        aggregateId: id,
        eventType: "payroll.finalized",
        payload: {
          payrollRunId: id,
          periodId: period.id,
          payslipsIssued: issued,
          totalNet: run.totalNet.toString(),
          employeeIds,
        },
      });
      return this.runDetails(tx, user.tenantId, id);
    });
  }

  async cancelRun(user: AuthUser, id: string) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const run = await tx.payrollRun.findUnique({ where: { id } });
      if (!run || run.tenantId !== user.tenantId) throw notFound("PAYROLL_RUN_NOT_FOUND", "Payroll run not found");
      if (run.status === "FINALIZED") throw conflict("PAYROLL_RUN_FINALIZED", "Finalized payroll runs cannot be cancelled");
      if (run.status === "CANCELLED") throw conflict("PAYROLL_RUN_CANCELLED", "Payroll run is already cancelled");
      const updated = await tx.payrollRun.update({ where: { id }, data: { status: "CANCELLED" } });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "payroll_run.cancelled",
        entityType: "PayrollRun",
        entityId: id,
        before: { status: run.status },
        after: { status: updated.status },
      });
      await this.outbox.emit(tx, {
        tenantId: user.tenantId,
        aggregateType: "PayrollRun",
        aggregateId: id,
        eventType: "payroll.cancelled",
        payload: { payrollRunId: id, periodId: run.periodId, previousStatus: run.status },
      });
      return updated;
    });
  }

  async listAdjustments(user: AuthUser, runId: string, query: PayrollListQueryDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const run = await tx.payrollRun.findUnique({ where: { id: runId } });
      if (!run || run.tenantId !== user.tenantId) throw notFound("PAYROLL_RUN_NOT_FOUND", "Payroll run not found");
      const { skip, take, page, pageSize } = pageArgs(query);
      const where: Prisma.PayrollAdjustmentWhereInput = {
        tenantId: user.tenantId,
        payrollRunId: runId,
        ...(query.employeeId ? { employeeId: query.employeeId } : {}),
      };
      const [rows, total] = await Promise.all([
        tx.payrollAdjustment.findMany({ where, orderBy: { createdAt: "asc" }, skip, take }),
        tx.payrollAdjustment.count({ where }),
      ]);
      const [employees, components] = await Promise.all([
        rows.length
          ? tx.employee.findMany({
              where: { id: { in: [...new Set(rows.map((row) => row.employeeId))] } },
              select: { id: true, employeeNumber: true, firstName: true, lastName: true },
            })
          : [],
        rows.length
          ? tx.salaryComponent.findMany({
              where: {
                id: {
                  in: rows
                    .map((row) => row.componentId)
                    .filter((value): value is string => Boolean(value)),
                },
              },
              select: { id: true, name: true, code: true, type: true },
            })
          : [],
      ]);
      const employeeById = new Map(employees.map((item) => [item.id, item]));
      const componentById = new Map(components.map((item) => [item.id, item]));
      return paginated(
        rows.map((row) => ({
          ...row,
          amount: moneyString(row.amount),
          employee: employeeById.get(row.employeeId) ?? null,
          component: row.componentId ? componentById.get(row.componentId) ?? null : null,
        })),
        total,
        page,
        pageSize,
      );
    });
  }

  private async resetCalculatedRun(
    tx: Prisma.TransactionClient,
    tenantId: string,
    run: { id: string; status: string },
  ): Promise<void> {
    if (run.status === "CALCULATED" || run.status === "FAILED") {
      await tx.payrollRunLine.deleteMany({ where: { tenantId, payrollRunId: run.id } });
      await tx.payrollRunEmployee.deleteMany({ where: { tenantId, payrollRunId: run.id } });
      await tx.payrollRun.update({
        where: { id: run.id },
        data: {
          status: "DRAFT",
          calculatedAt: null,
          failureReason: null,
          totalGross: "0",
          totalDeductions: "0",
          totalNet: "0",
          totalEmployerCost: "0",
        },
      });
    }
  }

  async createAdjustment(user: AuthUser, runId: string, input: PayrollAdjustmentDto) {
    return this.tenantPrisma.run(user.tenantId, (tx) => this.createAdjustmentInTransaction(tx, user, runId, input));
  }

  async createAdjustmentInTransaction(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    runId: string,
    input: PayrollAdjustmentDto,
    options: { offboardingId?: string | null } = {},
  ) {
    const run = await tx.payrollRun.findUnique({ where: { id: runId } });
    if (!run || run.tenantId !== user.tenantId) throw notFound("PAYROLL_RUN_NOT_FOUND", "Payroll run not found");
    if (!EDITABLE_ADJUSTMENT_RUN_STATUSES.includes(run.status)) {
      throw conflict("PAYROLL_RUN_LOCKED", "Adjustments can only be added before a payroll run is submitted for approval");
    }
    const employee = await tx.employee.findUnique({ where: { id: input.employeeId } });
    if (!employee || employee.tenantId !== user.tenantId || employee.deletedAt) {
      throw badRequest("INVALID_EMPLOYEE", "Employee not found");
    }
    if (input.componentId) {
      const component = await tx.salaryComponent.findUnique({ where: { id: input.componentId } });
      if (!component || component.tenantId !== user.tenantId) throw badRequest("INVALID_COMPONENT", "Salary component not found");
    }
    if (dec(input.amount).lte(0)) throw badRequest("INVALID_AMOUNT", "Adjustment amount must be greater than zero");
    const adjustment = await tx.payrollAdjustment.create({
      data: {
        tenantId: user.tenantId,
        payrollRunId: runId,
        employeeId: input.employeeId,
        componentId: input.componentId ?? null,
        offboardingId: options.offboardingId ?? null,
        description: input.description,
        amount: moneyString(input.amount),
        kind: input.kind,
        reason: input.reason,
        createdByUserId: user.userId,
      },
    });
    await this.resetCalculatedRun(tx, user.tenantId, run);
    await this.audit.record(tx, {
      tenantId: user.tenantId,
      action: "payroll_adjustment.created",
      entityType: "PayrollAdjustment",
      entityId: adjustment.id,
      after: {
        payrollRunId: runId,
        employeeId: adjustment.employeeId,
        offboardingId: adjustment.offboardingId,
        kind: adjustment.kind,
        amount: adjustment.amount.toString(),
        description: adjustment.description,
      },
      metadata: options.offboardingId ? { offboardingId: options.offboardingId } : undefined,
    });
    return adjustment;
  }

  async deleteAdjustment(user: AuthUser, runId: string, adjustmentId: string) {
    return this.tenantPrisma.run(user.tenantId, (tx) => this.deleteAdjustmentInTransaction(tx, user, runId, adjustmentId));
  }

  async deleteAdjustmentInTransaction(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    runId: string,
    adjustmentId: string,
    options: { offboardingId?: string } = {},
  ) {
    const run = await tx.payrollRun.findUnique({ where: { id: runId } });
    if (!run || run.tenantId !== user.tenantId) throw notFound("PAYROLL_RUN_NOT_FOUND", "Payroll run not found");
    if (!EDITABLE_ADJUSTMENT_RUN_STATUSES.includes(run.status)) {
      throw conflict("PAYROLL_RUN_LOCKED", "Adjustments can only be removed before a payroll run is submitted for approval");
    }
    const adjustment = await tx.payrollAdjustment.findUnique({ where: { id: adjustmentId } });
    if (
      !adjustment ||
      adjustment.tenantId !== user.tenantId ||
      adjustment.payrollRunId !== runId ||
      (options.offboardingId !== undefined && adjustment.offboardingId !== options.offboardingId)
    ) {
      throw notFound("PAYROLL_ADJUSTMENT_NOT_FOUND", "Payroll adjustment not found");
    }
    await tx.payrollAdjustment.delete({ where: { id: adjustmentId } });
    await this.resetCalculatedRun(tx, user.tenantId, run);
    await this.audit.record(tx, {
      tenantId: user.tenantId,
      action: "payroll_adjustment.deleted",
      entityType: "PayrollAdjustment",
      entityId: adjustmentId,
      before: {
        payrollRunId: runId,
        employeeId: adjustment.employeeId,
        offboardingId: adjustment.offboardingId,
        kind: adjustment.kind,
        amount: adjustment.amount.toString(),
        description: adjustment.description,
      },
      metadata: adjustment.offboardingId ? { offboardingId: adjustment.offboardingId } : undefined,
    });
    return { deleted: true };
  }

  private async payslipScope(user: AuthUser): Promise<string[] | null> {
    if (
      user.permissions.includes("payroll:read_all") ||
      user.permissions.includes("payroll:manage") ||
      user.permissions.includes("payroll:approve") ||
      user.permissions.includes("payroll:finalize")
    ) {
      return null;
    }
    if (user.permissions.includes("payroll:read_self")) {
      return user.employeeId ? [user.employeeId] : [];
    }
    return [];
  }

  async listPayslips(user: AuthUser, query: PayslipListQueryDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const scope = await this.payslipScope(user);
      if (scope !== null && scope.length === 0) return paginated([], 0, query.page ?? 1, query.pageSize ?? 20);
      const { skip, take, page, pageSize } = pageArgs(query);
      const and: Prisma.PayslipWhereInput[] = [{ tenantId: user.tenantId }];
      if (scope !== null) and.push({ employeeId: { in: scope } });
      if (query.employeeId) {
        if (scope !== null && !scope.includes(query.employeeId)) {
          throw forbidden("EMPLOYEE_OUT_OF_SCOPE", "Employee is outside your data scope");
        }
        and.push({ employeeId: query.employeeId });
      }
      if (query.payrollRunId) and.push({ payrollRunId: query.payrollRunId });
      if (query.from) and.push({ periodEnd: { gte: parseDateOnly(query.from) } });
      if (query.to) and.push({ periodStart: { lte: parseDateOnly(query.to) } });
      if (query.search) {
        and.push({
          OR: [
            { payslipNumber: { contains: query.search, mode: "insensitive" } },
            { snapshot: { path: ["employee", "firstName"], string_contains: query.search, mode: "insensitive" } },
          ],
        });
      }
      const where: Prisma.PayslipWhereInput = { AND: and };
      const [rows, total] = await Promise.all([
        tx.payslip.findMany({ where, orderBy: [{ issuedAt: "desc" }, { createdAt: "desc" }], skip, take }),
        tx.payslip.count({ where }),
      ]);
      const [employees, runs] = await Promise.all([
        rows.length
          ? tx.employee.findMany({
              where: { id: { in: [...new Set(rows.map((row) => row.employeeId))] } },
              select: { id: true, employeeNumber: true, firstName: true, lastName: true },
            })
          : [],
        rows.length
          ? tx.payrollRun.findMany({
              where: { id: { in: [...new Set(rows.map((row) => row.payrollRunId))] } },
              select: { id: true, name: true, status: true },
            })
          : [],
      ]);
      const employeeById = new Map(employees.map((item) => [item.id, item]));
      const runById = new Map(runs.map((item) => [item.id, item]));
      return paginated(
        rows.map((row) => ({
          id: row.id,
          tenantId: row.tenantId,
          payrollRunId: row.payrollRunId,
          runEmployeeId: row.runEmployeeId,
          employeeId: row.employeeId,
          payslipNumber: row.payslipNumber,
          periodStart: row.periodStart,
          periodEnd: row.periodEnd,
          payDate: row.payDate,
          grossPay: moneyString(row.grossPay),
          totalDeductions: moneyString(row.totalDeductions),
          netPay: moneyString(row.netPay),
          currency: row.currency,
          issuedAt: row.issuedAt,
          createdAt: row.createdAt,
          employee: employeeById.get(row.employeeId) ?? null,
          run: runById.get(row.payrollRunId) ?? null,
        })),
        total,
        page,
        pageSize,
      );
    });
  }

  async getPayslip(user: AuthUser, id: string) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const payslip = await tx.payslip.findUnique({ where: { id } });
      if (!payslip || payslip.tenantId !== user.tenantId) throw notFound("PAYSLIP_NOT_FOUND", "Payslip not found");
      const scope = await this.payslipScope(user);
      if (scope !== null && !scope.includes(payslip.employeeId)) {
        throw forbidden("EMPLOYEE_OUT_OF_SCOPE", "Payslip is outside your data scope");
      }
      const [employee, run] = await Promise.all([
        tx.employee.findUnique({
          where: { id: payslip.employeeId },
          select: { id: true, employeeNumber: true, firstName: true, lastName: true, email: true },
        }),
        tx.payrollRun.findUnique({
          where: { id: payslip.payrollRunId },
          select: { id: true, name: true, status: true, finalizedAt: true },
        }),
      ]);
      return {
        ...payslip,
        grossPay: moneyString(payslip.grossPay),
        totalDeductions: moneyString(payslip.totalDeductions),
        netPay: moneyString(payslip.netPay),
        employee: employee ?? null,
        run: run ?? null,
      };
    });
  }

  async payslipPdf(user: AuthUser, id: string) {
    const payslip = await this.getPayslip(user, id);
    const tenant = await this.tenantPrisma.run(user.tenantId, async (tx) =>
      tx.tenant.findUnique({ where: { id: user.tenantId }, select: { name: true } }),
    );
    const body = renderPayslipPdf({
      tenantName: tenant?.name ?? "HRMS",
      payslipNumber: payslip.payslipNumber,
      currency: payslip.currency,
      periodStart: payslip.periodStart,
      periodEnd: payslip.periodEnd,
      payDate: payslip.payDate,
      issuedAt: payslip.issuedAt,
      grossPay: payslip.grossPay,
      totalDeductions: payslip.totalDeductions,
      netPay: payslip.netPay,
      snapshot: payslip.snapshot,
      employee: payslip.employee,
      run: payslip.run,
    });
    return {
      body,
      fileName: `payslip-${payslip.payslipNumber}.pdf`,
      contentType: "application/pdf",
    };
  }
}
