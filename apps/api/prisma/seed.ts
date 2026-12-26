import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { PrismaClient } from "@prisma/client";
import * as argon2 from "argon2";
import {
  rolePermissionMap,
  roleScopeMap,
  systemRoleSlugs,
  type PermissionId,
  type SystemRoleSlug,
} from "@hrms/contracts";
import { ReferenceDataService } from "../src/common/reference-data.service";
import { sha256Hex } from "../src/common/utils";
import { BootstrapService } from "../src/modules/auth/bootstrap.service";

const prisma = new PrismaClient({
  datasourceUrl: process.env.DIRECT_DATABASE_URL ?? process.env.DATABASE_URL,
});

const DEMO_TENANT_SLUG = "demo";
const DEMO_PASSWORD = "DemoPass123!";
const SYSTEM_ROLE_NAMES: Record<SystemRoleSlug, string> = {
  owner: "Owner",
  admin: "Administrator",
  hr_manager: "HR Manager",
  payroll_officer: "Payroll Officer",
  recruiter: "Recruiter",
  manager: "Department Manager",
  employee: "Employee",
};

function stableId(key: string): string {
  const chars = createHash("sha256").update(`hrms-seed:${key}`).digest("hex").slice(0, 32).split("");
  chars[12] = "4";
  chars[16] = ((Number.parseInt(chars[16] ?? "0", 16) & 0x3) | 0x8).toString(16);
  const hex = chars.join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

function dateOnly(value: Date): Date {
  return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()));
}

function addDays(value: Date, days: number): Date {
  const next = new Date(value);
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

function currentYear(): number {
  return new Date().getUTCFullYear();
}

async function upsertRole(tenantId: string, slug: SystemRoleSlug, permissionIdsByKey: Map<string, string>): Promise<string> {
  const id = stableId(`role:${tenantId}:${slug}`);
  const role = await prisma.role.upsert({
    where: { id },
    update: {
      name: SYSTEM_ROLE_NAMES[slug],
      slug,
      dataScope: roleScopeMap[slug],
      isSystem: true,
    },
    create: {
      id,
      tenantId,
      name: SYSTEM_ROLE_NAMES[slug],
      slug,
      dataScope: roleScopeMap[slug],
      isSystem: true,
      description: `System role: ${SYSTEM_ROLE_NAMES[slug]}`,
    },
  });
  for (const key of rolePermissionMap[slug] as PermissionId[]) {
    const permissionId = permissionIdsByKey.get(key);
    if (!permissionId) continue;
    await prisma.rolePermission.upsert({
      where: { roleId_permissionId: { roleId: role.id, permissionId } },
      update: {},
      create: { tenantId, roleId: role.id, permissionId },
    });
  }
  return role.id;
}

async function main(): Promise<void> {
  if (process.env.NODE_ENV === "production" && process.env.ALLOW_PRODUCTION_SEED !== "true") {
    throw new Error("Refusing to seed demo data in production without ALLOW_PRODUCTION_SEED=true");
  }

  await new ReferenceDataService(prisma as never).sync();
  const permissions = await prisma.permission.findMany({ select: { id: true, key: true } });
  const permissionIdsByKey = new Map(permissions.map((permission) => [permission.key, permission.id]));

  const demoEmailList = [
    "owner@demo.hrms.local",
    "admin@demo.hrms.local",
    "hr@demo.hrms.local",
    "payroll@demo.hrms.local",
    "recruiter@demo.hrms.local",
    "manager@demo.hrms.local",
    "employee@demo.hrms.local",
    "aisha@demo.hrms.local",
    "marco@demo.hrms.local",
  ];
  const tenantId = stableId(`tenant:${DEMO_TENANT_SLUG}`);
  const existingDemo = await prisma.tenant.findUnique({ where: { slug: DEMO_TENANT_SLUG } });
  if (existingDemo && existingDemo.id !== tenantId) {
    await prisma.tenant.delete({ where: { id: existingDemo.id } });
    await prisma.user.deleteMany({ where: { email: { in: demoEmailList } } });
  }
  await prisma.tenant.upsert({
    where: { slug: DEMO_TENANT_SLUG },
    update: { name: "Demo Company", status: "ACTIVE", timezone: "UTC", currency: "USD" },
    create: {
      id: tenantId,
      name: "Demo Company",
      slug: DEMO_TENANT_SLUG,
      status: "ACTIVE",
      timezone: "UTC",
      currency: "USD",
    },
  });

  await prisma.tenantSettings.upsert({
    where: { tenantId },
    update: {
      weekStartDay: 1,
      fiscalYearStartMonth: 1,
      dateFormat: "YYYY-MM-DD",
      features: { payroll: true, recruitment: true, reports: true, api: true },
      branding: { primaryColor: "#2563eb", logoUrl: null },
    },
    create: {
      tenantId,
      weekStartDay: 1,
      fiscalYearStartMonth: 1,
      dateFormat: "YYYY-MM-DD",
      features: { payroll: true, recruitment: true, reports: true, api: true },
      branding: { primaryColor: "#2563eb", logoUrl: null },
    },
  });

  const growthPlan = await prisma.plan.findUnique({ where: { code: "GROWTH" } });
  if (growthPlan) {
    const subscriptionId = stableId(`subscription:${tenantId}`);
    const now = new Date();
    await prisma.subscription.upsert({
      where: { id: subscriptionId },
      update: { planId: growthPlan.id, status: "ACTIVE", seats: 100 },
      create: {
        id: subscriptionId,
        tenantId,
        planId: growthPlan.id,
        status: "ACTIVE",
        seats: 100,
        billingCycle: "MONTHLY",
        currentPeriodStart: dateOnly(now),
        currentPeriodEnd: addDays(dateOnly(now), 30),
      },
    });
    const invoiceId = stableId(`invoice:${tenantId}:0001`);
    await prisma.subscriptionInvoice.upsert({
      where: { id: invoiceId },
      update: {},
      create: {
        id: invoiceId,
        tenantId,
        subscriptionId,
        number: "INV-DEMO-0001",
        amount: growthPlan.priceMonthly,
        currency: "USD",
        status: "PAID",
        dueDate: dateOnly(addDays(now, -10)),
        paidAt: addDays(now, -12),
      },
    });
  }

  const roleIds: Record<SystemRoleSlug, string> = {} as Record<SystemRoleSlug, string>;
  for (const slug of systemRoleSlugs) {
    roleIds[slug] = await upsertRole(tenantId, slug, permissionIdsByKey);
  }

  const existingHq = await prisma.location.findUnique({
    where: { tenantId_code: { tenantId, code: "HQ" } },
  });
  const bootstrap = new BootstrapService();
  const defaults = existingHq
    ? {
        locationId: existingHq.id,
        departmentId: (await prisma.department.findUnique({ where: { tenantId_code: { tenantId, code: "GEN" } } }))!.id,
        scheduleId: (await prisma.workSchedule.findUnique({ where: { tenantId_code: { tenantId, code: "STD" } } }))!.id,
        salaryStructureId: (await prisma.salaryStructure.findUnique({ where: { tenantId_code: { tenantId, code: "STD" } } }))!.id,
        onboardingTemplateId: (await prisma.onboardingTemplate.findFirst({ where: { tenantId, name: "Default Onboarding" } }))!.id,
      }
    : await bootstrap.seedTenantDefaults(prisma as never, tenantId, { timezone: "UTC" });

  await prisma.location.upsert({
    where: { tenantId_code: { tenantId, code: "LDN" } },
    update: { name: "London Office", city: "London", country: "United Kingdom", timezone: "Europe/London" },
    create: {
      id: stableId(`location:${tenantId}:LDN`),
      tenantId,
      name: "London Office",
      code: "LDN",
      city: "London",
      country: "United Kingdom",
      timezone: "Europe/London",
    },
  });

  const departmentDefs = [
    { key: "ENG", name: "Engineering", description: "Product engineering and design" },
    { key: "SALES", name: "Sales", description: "Revenue and customer success" },
    { key: "FIN", name: "Finance", description: "Finance and payroll" },
    { key: "POPS", name: "People Operations", description: "HR, recruiting and culture" },
  ];
  const departmentIds: Record<string, string> = { GEN: defaults.departmentId };
  for (const def of departmentDefs) {
    const id = stableId(`department:${tenantId}:${def.key}`);
    await prisma.department.upsert({
      where: { id },
      update: { name: def.name, description: def.description },
      create: { id, tenantId, name: def.name, code: def.key, description: def.description },
    });
    departmentIds[def.key] = id;
  }

  const positionDefs = [
    { key: "HRM", title: "HR Manager", department: "POPS" },
    { key: "PAY", title: "Payroll Specialist", department: "FIN" },
    { key: "REC", title: "Recruiter", department: "POPS" },
    { key: "EMGR", title: "Engineering Manager", department: "ENG" },
    { key: "SWE", title: "Software Engineer", department: "ENG" },
    { key: "DES", title: "Product Designer", department: "ENG" },
    { key: "SAL", title: "Sales Representative", department: "SALES" },
  ];
  const positionIds: Record<string, string> = {};
  for (const def of positionDefs) {
    const id = stableId(`position:${tenantId}:${def.key}`);
    await prisma.position.upsert({
      where: { id },
      update: { title: def.title, departmentId: departmentIds[def.department] },
      create: {
        id,
        tenantId,
        title: def.title,
        code: def.key,
        departmentId: departmentIds[def.department],
      },
    });
    positionIds[def.key] = id;
  }

  const holidayId = stableId(`holiday:${tenantId}:newyear`);
  await prisma.holiday.upsert({
    where: { id: holidayId },
    update: {},
    create: {
      id: holidayId,
      tenantId,
      name: "New Year's Day",
      date: new Date(Date.UTC(currentYear(), 0, 1)),
      locationId: defaults.locationId,
      recurring: true,
    },
  });

  const passwordHash = await argon2.hash(DEMO_PASSWORD, { type: argon2.argon2id });

  interface SeedUser {
    key: string;
    email: string;
    firstName: string;
    lastName: string;
    role: SystemRoleSlug;
    employee?: {
      number: string;
      titleKey: string;
      department: string;
      manager?: string;
      hireDate: string;
      baseSalary: string;
      phone: string;
    };
  }

  const users: SeedUser[] = [
    { key: "owner", email: "owner@demo.hrms.local", firstName: "Olivia", lastName: "Owner", role: "owner" },
    { key: "admin", email: "admin@demo.hrms.local", firstName: "Adam", lastName: "Admin", role: "admin" },
    {
      key: "hr",
      email: "hr@demo.hrms.local",
      firstName: "Hannah",
      lastName: "Reyes",
      role: "hr_manager",
      employee: {
        number: "EMP-1001",
        titleKey: "HRM",
        department: "POPS",
        hireDate: "2021-03-01",
        baseSalary: "95000",
        phone: "+1-555-0101",
      },
    },
    {
      key: "payroll",
      email: "payroll@demo.hrms.local",
      firstName: "Priya",
      lastName: "Nair",
      role: "payroll_officer",
      employee: {
        number: "EMP-1002",
        titleKey: "PAY",
        department: "FIN",
        hireDate: "2022-01-10",
        baseSalary: "72000",
        phone: "+1-555-0102",
      },
    },
    {
      key: "recruiter",
      email: "recruiter@demo.hrms.local",
      firstName: "Diego",
      lastName: "Santos",
      role: "recruiter",
      employee: {
        number: "EMP-1003",
        titleKey: "REC",
        department: "POPS",
        hireDate: "2022-06-15",
        baseSalary: "65000",
        phone: "+1-555-0103",
      },
    },
    {
      key: "manager",
      email: "manager@demo.hrms.local",
      firstName: "Marcus",
      lastName: "Chen",
      role: "manager",
      employee: {
        number: "EMP-1004",
        titleKey: "EMGR",
        department: "ENG",
        hireDate: "2020-09-01",
        baseSalary: "130000",
        phone: "+1-555-0104",
      },
    },
    {
      key: "engineer",
      email: "employee@demo.hrms.local",
      firstName: "Elena",
      lastName: "Petrova",
      role: "employee",
      employee: {
        number: "EMP-1005",
        titleKey: "SWE",
        department: "ENG",
        manager: "manager",
        hireDate: "2023-02-01",
        baseSalary: "110000",
        phone: "+1-555-0105",
      },
    },
    {
      key: "designer",
      email: "aisha@demo.hrms.local",
      firstName: "Aisha",
      lastName: "Khan",
      role: "employee",
      employee: {
        number: "EMP-1006",
        titleKey: "DES",
        department: "ENG",
        manager: "manager",
        hireDate: "2023-07-17",
        baseSalary: "98000",
        phone: "+1-555-0106",
      },
    },
    {
      key: "sales",
      email: "marco@demo.hrms.local",
      firstName: "Marco",
      lastName: "Rossi",
      role: "employee",
      employee: {
        number: "EMP-1007",
        titleKey: "SAL",
        department: "SALES",
        hireDate: "2024-01-08",
        baseSalary: "78000",
        phone: "+1-555-0107",
      },
    },
  ];

  const userIds: Record<string, string> = {};
  const employeeIds: Record<string, string> = {};
  for (const user of users) {
    const userId = stableId(`user:${user.email}`);
    await prisma.user.upsert({
      where: { email: user.email },
      update: {
        firstName: user.firstName,
        lastName: user.lastName,
        passwordHash,
        status: "ACTIVE",
        emailVerifiedAt: new Date(),
      },
      create: {
        id: userId,
        email: user.email,
        passwordHash,
        firstName: user.firstName,
        lastName: user.lastName,
        status: "ACTIVE",
        emailVerifiedAt: new Date(),
      },
    });
    userIds[user.key] = userId;

    let employeeId: string | null = null;
    if (user.employee) {
      employeeId = stableId(`employee:${tenantId}:${user.employee.number}`);
      employeeIds[user.key] = employeeId;
      const managerId = user.employee.manager ? employeeIds[user.employee.manager] ?? null : null;
      const employeeData = {
        tenantId,
        employeeNumber: user.employee.number,
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        phone: user.employee.phone,
        departmentId: departmentIds[user.employee.department],
        positionId: positionIds[user.employee.titleKey],
        locationId: defaults.locationId,
        managerEmployeeId: managerId,
        workScheduleId: defaults.scheduleId,
        employmentType: "FULL_TIME" as const,
        hireDate: new Date(`${user.employee.hireDate}T00:00:00.000Z`),
        status: "ACTIVE" as const,
        userId,
      };
      await prisma.employee.upsert({
        where: { id: employeeId },
        update: employeeData,
        create: { id: employeeId, ...employeeData },
      });
      await prisma.employmentHistory.upsert({
        where: { id: stableId(`employment-history:${employeeId}:hire`) },
        update: {},
        create: {
          id: stableId(`employment-history:${employeeId}:hire`),
          tenantId,
          employeeId,
          changeType: "HIRE",
          effectiveDate: employeeData.hireDate,
          after: { status: "ACTIVE", positionId: employeeData.positionId, departmentId: employeeData.departmentId },
          note: "Seeded hire record",
        },
      });
      await prisma.employeeSalaryAssignment.upsert({
        where: { id: stableId(`salary-assignment:${employeeId}`) },
        update: { baseSalary: user.employee.baseSalary, structureId: defaults.salaryStructureId },
        create: {
          id: stableId(`salary-assignment:${employeeId}`),
          tenantId,
          employeeId,
          structureId: defaults.salaryStructureId,
          baseSalary: user.employee.baseSalary,
          currency: "USD",
          effectiveFrom: employeeData.hireDate,
          status: "ACTIVE",
        },
      });
      await prisma.emergencyContact.upsert({
        where: { id: stableId(`emergency-contact:${employeeId}`) },
        update: {},
        create: {
          id: stableId(`emergency-contact:${employeeId}`),
          tenantId,
          employeeId,
          name: "Emergency Contact",
          relationship: "Family",
          phone: "+1-555-0199",
          isPrimary: true,
        },
      });
      const leaveTypes = await prisma.leaveType.findMany({ where: { tenantId } });
      for (const leaveType of leaveTypes) {
        const entitlement =
          leaveType.code === "ANNUAL" ? 21 : leaveType.code === "SICK" ? 10 : 0;
        await prisma.leaveBalance.upsert({
          where: {
            tenantId_employeeId_leaveTypeId_year: {
              tenantId,
              employeeId,
              leaveTypeId: leaveType.id,
              year: currentYear(),
            },
          },
          update: {},
          create: {
            tenantId,
            employeeId,
            leaveTypeId: leaveType.id,
            year: currentYear(),
            entitledDays: entitlement,
            accruedDays: entitlement,
          },
        });
      }
    }

    const membershipId = stableId(`membership:${tenantId}:${userId}`);
    await prisma.membership.upsert({
      where: { tenantId_userId: { tenantId, userId } },
      update: { employeeId, status: "ACTIVE" },
      create: { id: membershipId, tenantId, userId, employeeId, status: "ACTIVE" },
    });
    await prisma.membershipRole.upsert({
      where: { membershipId_roleId: { membershipId, roleId: roleIds[user.role] } },
      update: {},
      create: { tenantId, membershipId, roleId: roleIds[user.role] },
    });
    if (user.employee) {
      const department = departmentDefs.find((item) => item.key === user.employee!.department);
      if (department && user.key === "manager") {
        await prisma.department.update({ where: { id: departmentIds[department.key] }, data: { managerEmployeeId: employeeId } });
      }
      if (department && user.key === "hr") {
        await prisma.department.update({ where: { id: departmentIds[department.key] }, data: { managerEmployeeId: employeeId } });
      }
      if (department && user.key === "payroll") {
        await prisma.department.update({ where: { id: departmentIds[department.key] }, data: { managerEmployeeId: employeeId } });
      }
    }
  }

  await prisma.numberSequence.upsert({
    where: { tenantId_key: { tenantId, key: "employee" } },
    update: { nextValue: 2000 },
    create: { tenantId, key: "employee", prefix: "EMP-", nextValue: 2000, padding: 4 },
  });

  const annualLeave = await prisma.leaveType.findUnique({
    where: { tenantId_code: { tenantId, code: "ANNUAL" } },
  });
  const sickLeave = await prisma.leaveType.findUnique({
    where: { tenantId_code: { tenantId, code: "SICK" } },
  });
  if (annualLeave && sickLeave) {
    const elena = employeeIds.engineer!;
    const marco = employeeIds.sales!;
    const requests = [
      {
        key: "elena-annual",
        employeeId: elena,
        leaveTypeId: annualLeave.id,
        startDate: addDays(dateOnly(new Date()), 14),
        endDate: addDays(dateOnly(new Date()), 16),
        totalDays: 3,
        reason: "Family trip",
        status: "APPROVED" as const,
        approverId: employeeIds.manager!,
        decidedAt: addDays(new Date(), -2),
        days: [0, 1, 2],
      },
      {
        key: "marco-sick",
        employeeId: marco,
        leaveTypeId: sickLeave.id,
        startDate: addDays(dateOnly(new Date()), 3),
        endDate: addDays(dateOnly(new Date()), 3),
        totalDays: 1,
        reason: "Medical appointment",
        status: "PENDING" as const,
        approverId: null,
        decidedAt: null,
        days: [0],
      },
    ];
    for (const request of requests) {
      const leaveRequestId = stableId(`leave-request:${tenantId}:${request.key}`);
      const existingRequest = await prisma.leaveRequest.findUnique({ where: { id: leaveRequestId } });
      if (!existingRequest) {
        await prisma.leaveRequest.create({
          data: {
            id: leaveRequestId,
            tenantId,
            employeeId: request.employeeId,
            leaveTypeId: request.leaveTypeId,
            startDate: request.startDate,
            endDate: request.endDate,
            totalDays: request.totalDays,
            reason: request.reason,
            status: request.status,
            currentApproverEmployeeId: request.status === "PENDING" ? employeeIds.manager! : null,
            decidedAt: request.decidedAt,
          },
        });
        for (const offset of request.days) {
          const day = addDays(request.startDate, offset);
          await prisma.leaveRequestDay.upsert({
            where: { leaveRequestId_date: { leaveRequestId, date: day } },
            update: {},
            create: {
              tenantId,
              leaveRequestId,
              date: day,
              portion: "FULL",
              days: 1,
            },
          });
        }
        await prisma.leaveApproval.upsert({
          where: { id: stableId(`leave-approval:${leaveRequestId}`) },
          update: {},
          create: {
            id: stableId(`leave-approval:${leaveRequestId}`),
            tenantId,
            leaveRequestId,
            approverEmployeeId: request.approverId,
            decision: request.status === "APPROVED" ? "APPROVED" : "PENDING",
            note: request.status === "APPROVED" ? "Approved by manager" : null,
          },
        });
      }
    }
    const elenaBalance = await prisma.leaveBalance.findUnique({
      where: {
        tenantId_employeeId_leaveTypeId_year: {
          tenantId,
          employeeId: elena,
          leaveTypeId: annualLeave.id,
          year: currentYear(),
        },
      },
    });
    if (elenaBalance && Number(elenaBalance.usedDays) === 0) {
      await prisma.leaveBalance.update({
        where: { id: elenaBalance.id },
        data: { usedDays: 3, accruedDays: Number(elenaBalance.accruedDays) - 3 },
      });
      const ledgerId = stableId(`leave-ledger:${tenantId}:elena-annual`);
      await prisma.leaveLedger.upsert({
        where: { id: ledgerId },
        update: {},
        create: {
          id: ledgerId,
          tenantId,
          employeeId: elena,
          leaveTypeId: annualLeave.id,
          date: dateOnly(new Date()),
          deltaDays: -3,
          entryType: "APPROVAL",
          referenceType: "LeaveRequest",
          referenceId: stableId(`leave-request:${tenantId}:elena-annual`),
          note: "Approved annual leave",
        },
      });
    }
  }

  const periodNow = new Date();
  const periodYear = periodNow.getUTCFullYear();
  const periodMonth = periodNow.getUTCMonth() + 1;
  const periodStart = new Date(Date.UTC(periodYear, periodMonth - 1, 1));
  const periodEnd = new Date(Date.UTC(periodYear, periodMonth, 0));
  const periodId = stableId(`payroll-period:${tenantId}:${periodYear}-${periodMonth}`);
  await prisma.payrollPeriod.upsert({
    where: { id: periodId },
    update: {},
    create: {
      id: periodId,
      tenantId,
      year: periodYear,
      month: periodMonth,
      startDate: periodStart,
      endDate: periodEnd,
      payDate: periodEnd,
      status: "OPEN",
    },
  });

  const requisitionId = stableId(`requisition:${tenantId}:swe-2026`);
  await prisma.jobRequisition.upsert({
    where: { id: requisitionId },
    update: {},
    create: {
      id: requisitionId,
      tenantId,
      title: "Senior Software Engineer",
      departmentId: departmentIds.ENG,
      positionId: positionIds.SWE,
      locationId: defaults.locationId,
      hiringManagerEmployeeId: employeeIds.manager!,
      employmentType: "FULL_TIME",
      openings: 1,
      description: "Build and operate our HR platform services.",
      requirements: "5+ years of backend engineering experience with TypeScript and PostgreSQL.",
      salaryMin: "120000",
      salaryMax: "150000",
      currency: "USD",
      status: "OPEN",
      createdByUserId: userIds.recruiter!,
      closesAt: addDays(dateOnly(periodNow), 30),
    },
  });
  const candidateOneId = stableId(`candidate:${tenantId}:jordan`);
  const candidateTwoId = stableId(`candidate:${tenantId}:sam`);
  await prisma.candidate.upsert({
    where: { id: candidateOneId },
    update: {},
    create: {
      id: candidateOneId,
      tenantId,
      firstName: "Jordan",
      lastName: "Lee",
      email: "jordan.lee@example.test",
      phone: "+1-555-0201",
      source: "LinkedIn",
    },
  });
  await prisma.candidate.upsert({
    where: { id: candidateTwoId },
    update: {},
    create: {
      id: candidateTwoId,
      tenantId,
      firstName: "Sam",
      lastName: "Patel",
      email: "sam.patel@example.test",
      phone: "+1-555-0202",
      source: "Referral",
    },
  });
  const applicationOneId = stableId(`application:${tenantId}:jordan`);
  const applicationTwoId = stableId(`application:${tenantId}:sam`);
  await prisma.application.upsert({
    where: { id: applicationOneId },
    update: {},
    create: {
      id: applicationOneId,
      tenantId,
      candidateId: candidateOneId,
      requisitionId,
      stage: "OFFER",
      status: "ACTIVE",
      notes: "Strong systems design interview.",
    },
  });
  await prisma.application.upsert({
    where: { id: applicationTwoId },
    update: {},
    create: {
      id: applicationTwoId,
      tenantId,
      candidateId: candidateTwoId,
      requisitionId,
      stage: "SCREENING",
      status: "ACTIVE",
    },
  });
  const interviewId = stableId(`interview:${tenantId}:jordan`);
  await prisma.interview.upsert({
    where: { id: interviewId },
    update: {},
    create: {
      id: interviewId,
      tenantId,
      applicationId: applicationOneId,
      interviewerEmployeeId: employeeIds.manager!,
      scheduledAt: addDays(periodNow, -5),
      durationMinutes: 60,
      mode: "VIDEO",
      notes: "Technical interview",
      status: "COMPLETED",
      score: 5,
      recommendation: "STRONG_HIRE",
      feedback: "Excellent depth on distributed systems.",
    },
  });
  const offerId = stableId(`offer:${tenantId}:jordan`);
  await prisma.offer.upsert({
    where: { id: offerId },
    update: {},
    create: {
      id: offerId,
      tenantId,
      applicationId: applicationOneId,
      positionId: positionIds.SWE,
      departmentId: departmentIds.ENG,
      baseSalary: "135000",
      currency: "USD",
      startDate: addDays(dateOnly(periodNow), 30),
      expiresAt: addDays(dateOnly(periodNow), 10),
      status: "DRAFT",
      notes: "Pending hiring manager review",
      createdByUserId: userIds.recruiter!,
    },
  });

  const onboardingId = stableId(`onboarding:${tenantId}:aisha`);
  await prisma.onboardingInstance.upsert({
    where: { id: onboardingId },
    update: {},
    create: {
      id: onboardingId,
      tenantId,
      employeeId: employeeIds.designer!,
      templateId: defaults.onboardingTemplateId,
      startDate: addDays(dateOnly(periodNow), 7),
      status: "IN_PROGRESS",
    },
  });
  const templateTasks = await prisma.onboardingTemplateTask.findMany({
    where: { templateId: defaults.onboardingTemplateId },
    orderBy: { sortOrder: "asc" },
  });
  for (const task of templateTasks) {
    const taskId = stableId(`onboarding-task:${onboardingId}:${task.sortOrder}`);
    await prisma.onboardingTask.upsert({
      where: { id: taskId },
      update: {},
      create: {
        id: taskId,
        tenantId,
        onboardingId,
        title: task.title,
        description: task.description,
        category: task.category,
        dueDate: addDays(addDays(dateOnly(periodNow), 7), task.dueOffsetDays),
        assigneeRole: task.assigneeRole,
        status: task.sortOrder === 1 ? "COMPLETED" : task.sortOrder === 2 ? "IN_PROGRESS" : "PENDING",
        completedAt: task.sortOrder === 1 ? new Date() : null,
        sortOrder: task.sortOrder,
      },
    });
  }

  const offboardingId = stableId(`offboarding:${tenantId}:marco`);
  await prisma.offboardingInstance.upsert({
    where: { id: offboardingId },
    update: {},
    create: {
      id: offboardingId,
      tenantId,
      employeeId: employeeIds.sales!,
      lastWorkingDate: addDays(dateOnly(periodNow), 21),
      reason: "Resignation",
      status: "IN_PROGRESS",
    },
  });
  const offboardingTasks = [
    { key: "handover", title: "Complete knowledge transfer and handover", category: "HR", assigneeRole: "EMPLOYEE", status: "IN_PROGRESS" as const },
    { key: "equipment", title: "Return laptop and equipment", category: "IT", assigneeRole: "IT", status: "PENDING" as const },
    { key: "access", title: "Revoke system access", category: "SECURITY", assigneeRole: "IT", status: "PENDING" as const },
  ];
  for (const [index, task] of offboardingTasks.entries()) {
    const taskId = stableId(`offboarding-task:${offboardingId}:${task.key}`);
    await prisma.offboardingTask.upsert({
      where: { id: taskId },
      update: {},
      create: {
        id: taskId,
        tenantId,
        offboardingId,
        title: task.title,
        category: task.category,
        assigneeRole: task.assigneeRole,
        status: task.status,
        sortOrder: index + 1,
      },
    });
  }

  const cycleId = stableId(`performance-cycle:${tenantId}:${currentYear()}`);
  await prisma.performanceCycle.upsert({
    where: { id: cycleId },
    update: {},
    create: {
      id: cycleId,
      tenantId,
      name: `Annual Performance ${currentYear()}`,
      startDate: new Date(Date.UTC(currentYear(), 0, 1)),
      endDate: new Date(Date.UTC(currentYear(), 11, 31)),
      status: "ACTIVE",
    },
  });
  const goalId = stableId(`goal:${tenantId}:elena`);
  await prisma.goal.upsert({
    where: { id: goalId },
    update: {},
    create: {
      id: goalId,
      tenantId,
      cycleId,
      employeeId: employeeIds.engineer!,
      title: "Improve API p95 latency by 30%",
      description: "Optimize hot query paths and add caching.",
      target: "30% reduction",
      weight: 40,
      dueDate: new Date(Date.UTC(currentYear(), 11, 15)),
      progress: 45,
      status: "ACTIVE",
    },
  });
  const reviewId = stableId(`review:${tenantId}:elena`);
  await prisma.performanceReview.upsert({
    where: { id: reviewId },
    update: {},
    create: {
      id: reviewId,
      tenantId,
      cycleId,
      employeeId: employeeIds.engineer!,
      reviewerEmployeeId: employeeIds.manager!,
      type: "MANAGER",
      status: "DRAFT",
      dueDate: new Date(Date.UTC(currentYear(), 11, 20)),
    },
  });

  const courseId = stableId(`course:${tenantId}:security`);
  await prisma.trainingCourse.upsert({
    where: { id: courseId },
    update: {},
    create: {
      id: courseId,
      tenantId,
      title: "Security Awareness",
      code: "SEC-101",
      description: "Annual security and privacy awareness training",
      category: "Compliance",
      durationHours: "2.00",
      isMandatory: true,
      status: "ACTIVE",
    },
  });
  const sessionId = stableId(`training-session:${tenantId}:security-q1`);
  await prisma.trainingSession.upsert({
    where: { id: sessionId },
    update: {},
    create: {
      id: sessionId,
      tenantId,
      courseId,
      title: "Security Awareness Live Session",
      startsAt: addDays(periodNow, 10),
      endsAt: addDays(periodNow, 10),
      location: "Virtual",
      capacity: 50,
      status: "SCHEDULED",
    },
  });
  await prisma.trainingEnrollment.upsert({
    where: { sessionId_employeeId: { sessionId, employeeId: employeeIds.engineer! } },
    update: {},
    create: {
      tenantId,
      sessionId,
      employeeId: employeeIds.engineer!,
      status: "ENROLLED",
    },
  });

  const documentId = stableId(`document:${tenantId}:handbook`);
  const documentContent = Buffer.from(
    "Demo Company Employee Handbook\n\nThis is a seeded sample document for local development.\n",
    "utf8",
  );
  const storageKey = `${tenantId}/${documentId}/v1-employee-handbook.txt`;
  const checksum = sha256Hex(documentContent.toString("base64"));
  await prisma.document.upsert({
    where: { id: documentId },
    update: {},
    create: {
      id: documentId,
      tenantId,
      employeeId: null,
      title: "Employee Handbook",
      category: "POLICY",
      visibility: "TENANT",
      fileName: "employee-handbook.txt",
      storageKey,
      mimeType: "text/plain",
      sizeBytes: documentContent.byteLength,
      checksum,
      version: 1,
      uploadedByUserId: userIds.hr!,
      status: "ACTIVE",
    },
  });
  if ((process.env.STORAGE_DRIVER ?? "local") === "local") {
    const storageDir = resolve(process.env.STORAGE_DIR ?? join(process.cwd(), ".data", "documents"));
    const path = resolve(storageDir, storageKey);
    if (path.startsWith(`${storageDir}/`)) {
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, documentContent);
    }
  }

  const notificationId = stableId(`notification:${tenantId}:welcome`);
  await prisma.notification.upsert({
    where: { id: notificationId },
    update: {},
    create: {
      id: notificationId,
      tenantId,
      userId: userIds.engineer!,
      type: "SYSTEM",
      title: "Welcome to Demo Company HR",
      body: "Your employee profile is ready. Explore leave, payroll and training from the sidebar.",
      link: "/dashboard",
    },
  });

  console.log("Seed complete.");
  console.log(`Demo tenant: ${DEMO_TENANT_SLUG}`);
  console.log(`Demo password for all seeded users: ${DEMO_PASSWORD}`);
  console.log("Users: owner, admin, hr, payroll, recruiter, manager, employee (and aisha, marco) @demo.hrms.local");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
