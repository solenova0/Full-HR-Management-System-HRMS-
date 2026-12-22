import { Injectable, Logger, OnApplicationBootstrap } from "@nestjs/common";
import { permissionIds, permissionMeta } from "@hrms/contracts";
import { PrismaService } from "./prisma/prisma.service";

const DEFAULT_PLANS = [
  {
    name: "Starter",
    code: "STARTER",
    description: "For small teams getting started",
    employeeLimit: 25,
    storageLimitMb: 1024,
    priceMonthly: "0.00",
    features: { payroll: true, recruitment: true, reports: true, sso: false },
  },
  {
    name: "Growth",
    code: "GROWTH",
    description: "For growing organizations",
    employeeLimit: 250,
    storageLimitMb: 10240,
    priceMonthly: "199.00",
    features: { payroll: true, recruitment: true, reports: true, sso: true, api: true },
  },
  {
    name: "Enterprise",
    code: "ENTERPRISE",
    description: "Unlimited scale with priority support",
    employeeLimit: 10000,
    storageLimitMb: 102400,
    priceMonthly: "999.00",
    features: { payroll: true, recruitment: true, reports: true, sso: true, api: true, audit_export: true },
  },
] as const;

@Injectable()
export class ReferenceDataService implements OnApplicationBootstrap {
  private readonly logger = new Logger(ReferenceDataService.name);

  constructor(private readonly prisma: PrismaService) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.sync();
    this.logger.log("Reference permissions and plans synchronized");
  }

  async sync(): Promise<void> {
    for (const key of permissionIds) {
      const meta = permissionMeta[key];
      await this.prisma.permission.upsert({
        where: { key },
        update: { module: meta.module, action: meta.action, description: meta.description },
        create: { key, module: meta.module, action: meta.action, description: meta.description },
      });
    }
    for (const plan of DEFAULT_PLANS) {
      const existing = await this.prisma.plan.findUnique({ where: { code: plan.code } });
      if (!existing) {
        await this.prisma.plan.create({
          data: {
            name: plan.name,
            code: plan.code,
            description: plan.description,
            employeeLimit: plan.employeeLimit,
            storageLimitMb: plan.storageLimitMb,
            priceMonthly: plan.priceMonthly,
            features: plan.features,
          },
        });
      }
    }
  }
}
