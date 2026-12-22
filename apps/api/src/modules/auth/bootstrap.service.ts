import { Injectable } from "@nestjs/common";
import type { Prisma } from "@prisma/client";

export interface BootstrapResult {
  locationId: string;
  departmentId: string;
  scheduleId: string;
  salaryStructureId: string;
  onboardingTemplateId: string;
}

@Injectable()
export class BootstrapService {
  async seedTenantDefaults(
    tx: Prisma.TransactionClient,
    tenantId: string,
    options: { timezone: string } = { timezone: "UTC" },
  ): Promise<BootstrapResult> {
    const location = await tx.location.create({
      data: {
        tenantId,
        name: "Head Office",
        code: "HQ",
        city: "Head Office",
        timezone: options.timezone,
      },
    });
    const department = await tx.department.create({
      data: { tenantId, name: "General", code: "GEN", description: "Default department" },
    });
    const schedule = await tx.workSchedule.create({
      data: {
        tenantId,
        name: "Standard Week",
        code: "STD",
        timezone: options.timezone,
        weeklyHours: 40,
        isDefault: true,
      },
    });
    await tx.workScheduleDay.createMany({
      data: [
        { tenantId, scheduleId: schedule.id, dayOfWeek: 0, isWorkingDay: false, startTime: "09:00", endTime: "17:00", breakMinutes: 0 },
        { tenantId, scheduleId: schedule.id, dayOfWeek: 1, isWorkingDay: true, startTime: "09:00", endTime: "17:00", breakMinutes: 60 },
        { tenantId, scheduleId: schedule.id, dayOfWeek: 2, isWorkingDay: true, startTime: "09:00", endTime: "17:00", breakMinutes: 60 },
        { tenantId, scheduleId: schedule.id, dayOfWeek: 3, isWorkingDay: true, startTime: "09:00", endTime: "17:00", breakMinutes: 60 },
        { tenantId, scheduleId: schedule.id, dayOfWeek: 4, isWorkingDay: true, startTime: "09:00", endTime: "17:00", breakMinutes: 60 },
        { tenantId, scheduleId: schedule.id, dayOfWeek: 5, isWorkingDay: true, startTime: "09:00", endTime: "17:00", breakMinutes: 60 },
        { tenantId, scheduleId: schedule.id, dayOfWeek: 6, isWorkingDay: false, startTime: "09:00", endTime: "17:00", breakMinutes: 0 },
      ],
    });

    const yearStart = new Date(Date.UTC(new Date().getUTCFullYear(), 0, 1));
    const leaveDefinitions = [
      {
        name: "Annual Leave",
        code: "ANNUAL",
        color: "#2563eb",
        accrualMethod: "MONTHLY_ACCRUAL" as const,
        accrualFrequency: "MONTHLY" as const,
        accrualRateDays: 1.75,
        entitlementDays: 21,
        maxCarryOverDays: 5,
        negativeBalanceAllowed: false,
      },
      {
        name: "Sick Leave",
        code: "SICK",
        color: "#dc2626",
        accrualMethod: "ANNUAL_GRANT" as const,
        accrualFrequency: "ANNUAL" as const,
        accrualRateDays: 0,
        entitlementDays: 10,
        maxCarryOverDays: 0,
        negativeBalanceAllowed: false,
      },
      {
        name: "Unpaid Leave",
        code: "UNPAID",
        color: "#64748b",
        accrualMethod: "ANNUAL_GRANT" as const,
        accrualFrequency: "ANNUAL" as const,
        accrualRateDays: 0,
        entitlementDays: 0,
        maxCarryOverDays: 0,
        negativeBalanceAllowed: true,
      },
    ];
    for (const def of leaveDefinitions) {
      const leaveType = await tx.leaveType.create({
        data: {
          tenantId,
          name: def.name,
          code: def.code,
          color: def.color,
          requiresApproval: true,
          allowHalfDay: true,
        },
      });
      await tx.leavePolicy.create({
        data: {
          tenantId,
          leaveTypeId: leaveType.id,
          accrualMethod: def.accrualMethod,
          accrualFrequency: def.accrualFrequency,
          accrualRateDays: def.accrualRateDays,
          entitlementDays: def.entitlementDays,
          maxCarryOverDays: def.maxCarryOverDays,
          carryOverExpiryMonths: 3,
          probationEligible: true,
          negativeBalanceAllowed: def.negativeBalanceAllowed,
          effectiveFrom: yearStart,
        },
      });
    }

    const tax = await tx.salaryComponent.create({
      data: {
        tenantId,
        name: "Income Tax",
        code: "TAX",
        type: "DEDUCTION",
        calculationType: "PERCENTAGE",
        defaultPercentage: 10,
        taxable: false,
        pensionable: false,
        sortOrder: 10,
        description: "Configurable payroll income tax withholding",
      },
    });
    const pensionEmployee = await tx.salaryComponent.create({
      data: {
        tenantId,
        name: "Pension (Employee)",
        code: "PENSION_EMP",
        type: "DEDUCTION",
        calculationType: "PERCENTAGE",
        defaultPercentage: 5,
        taxable: false,
        pensionable: true,
        sortOrder: 20,
      },
    });
    const pensionEmployer = await tx.salaryComponent.create({
      data: {
        tenantId,
        name: "Pension (Employer)",
        code: "PENSION_ER",
        type: "EMPLOYER_CONTRIBUTION",
        calculationType: "PERCENTAGE",
        defaultPercentage: 5,
        taxable: false,
        pensionable: true,
        sortOrder: 30,
      },
    });
    const structure = await tx.salaryStructure.create({
      data: {
        tenantId,
        name: "Standard Structure",
        code: "STD",
        description: "Default base salary plus configurable statutory deductions",
        status: "ACTIVE",
      },
    });
    await tx.salaryStructureComponent.createMany({
      data: [
        { tenantId, structureId: structure.id, componentId: tax.id, sortOrder: 10 },
        { tenantId, structureId: structure.id, componentId: pensionEmployee.id, sortOrder: 20 },
        { tenantId, structureId: structure.id, componentId: pensionEmployer.id, sortOrder: 30 },
      ],
    });

    const template = await tx.onboardingTemplate.create({
      data: {
        tenantId,
        name: "Default Onboarding",
        isActive: true,
      },
    });
    await tx.onboardingTemplateTask.createMany({
      data: [
        {
          tenantId,
          templateId: template.id,
          title: "Submit signed employment contract",
          category: "DOCUMENTS",
          assigneeRole: "HR",
          dueOffsetDays: 0,
          sortOrder: 1,
        },
        {
          tenantId,
          templateId: template.id,
          title: "Provide identity and tax documents",
          category: "COMPLIANCE",
          assigneeRole: "EMPLOYEE",
          dueOffsetDays: 1,
          sortOrder: 2,
        },
        {
          tenantId,
          templateId: template.id,
          title: "Set up work accounts, email and equipment",
          category: "IT",
          assigneeRole: "IT",
          dueOffsetDays: 1,
          sortOrder: 3,
        },
        {
          tenantId,
          templateId: template.id,
          title: "Complete HR and policy orientation",
          category: "TRAINING",
          assigneeRole: "EMPLOYEE",
          dueOffsetDays: 3,
          sortOrder: 4,
        },
      ],
    });

    return {
      locationId: location.id,
      departmentId: department.id,
      scheduleId: schedule.id,
      salaryStructureId: structure.id,
      onboardingTemplateId: template.id,
    };
  }
}
