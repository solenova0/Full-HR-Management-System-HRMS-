import { Injectable } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { AuditService } from "../../common/audit.service";
import type { AuthUser } from "../../common/decorators";
import type { SettingsUpdateDto } from "../../common/dto";
import { notFound } from "../../common/errors";
import { TenantPrismaService } from "../../common/prisma/tenant-prisma.service";

function asRecord(value: Prisma.JsonValue | null | undefined): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

@Injectable()
export class SettingsService {
  constructor(
    private readonly tenantPrisma: TenantPrismaService,
    private readonly audit: AuditService,
  ) {}

  private async loadSettings(tx: Prisma.TransactionClient, tenantId: string) {
    const tenant = await tx.tenant.findUnique({ where: { id: tenantId } });
    if (!tenant || tenant.deletedAt) throw notFound("TENANT_NOT_FOUND", "Workspace not found");
    let settings = await tx.tenantSettings.findUnique({ where: { tenantId } });
    if (!settings) {
      settings = await tx.tenantSettings.create({ data: { tenantId } });
    }
    return { tenant, settings };
  }

  private present(
    tenant: NonNullable<Awaited<ReturnType<Prisma.TransactionClient["tenant"]["findUnique"]>>>,
    settings: NonNullable<Awaited<ReturnType<Prisma.TransactionClient["tenantSettings"]["findUnique"]>>>,
  ) {
    return {
      tenantId: tenant.id,
      companyName: tenant.name,
      slug: tenant.slug,
      status: tenant.status,
      timezone: tenant.timezone,
      currency: tenant.currency,
      locale: tenant.locale,
      weekStartDay: settings.weekStartDay,
      fiscalYearStartMonth: settings.fiscalYearStartMonth,
      dateFormat: settings.dateFormat,
      features: settings.features,
      branding: settings.branding,
      updatedAt: settings.updatedAt,
    };
  }

  async get(user: AuthUser) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const { tenant, settings } = await this.loadSettings(tx, user.tenantId);
      return this.present(tenant, settings);
    });
  }

  async update(user: AuthUser, input: SettingsUpdateDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const { tenant, settings } = await this.loadSettings(tx, user.tenantId);
      const before = this.present(tenant, settings);
      const nextFeatures =
        input.features !== undefined
          ? { ...asRecord(settings.features), ...input.features }
          : asRecord(settings.features);
      const nextBranding =
        input.branding !== undefined
          ? { ...asRecord(settings.branding), ...input.branding }
          : asRecord(settings.branding);
      const updatedTenant = await tx.tenant.update({
        where: { id: tenant.id },
        data: {
          ...(input.companyName !== undefined ? { name: input.companyName } : {}),
          ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
          ...(input.currency !== undefined ? { currency: input.currency.toUpperCase() } : {}),
          ...(input.locale !== undefined ? { locale: input.locale } : {}),
        },
      });
      const updatedSettings = await tx.tenantSettings.update({
        where: { tenantId: user.tenantId },
        data: {
          ...(input.weekStartDay !== undefined ? { weekStartDay: input.weekStartDay } : {}),
          ...(input.fiscalYearStartMonth !== undefined ? { fiscalYearStartMonth: input.fiscalYearStartMonth } : {}),
          ...(input.dateFormat !== undefined ? { dateFormat: input.dateFormat } : {}),
          ...(input.features !== undefined ? { features: nextFeatures as Prisma.InputJsonValue } : {}),
          ...(input.branding !== undefined ? { branding: nextBranding as Prisma.InputJsonValue } : {}),
        },
      });
      const after = this.present(updatedTenant, updatedSettings);
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "settings.updated",
        entityType: "TenantSettings",
        entityId: settings.id,
        before,
        after,
      });
      return after;
    });
  }
}
