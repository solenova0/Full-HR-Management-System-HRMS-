import { Injectable } from "@nestjs/common";
import { Prisma, type Plan, type Subscription, type SubscriptionInvoice } from "@prisma/client";
import { AuditService } from "../../common/audit.service";
import type { AuthUser } from "../../common/decorators";
import type {
  CreatePlanDto,
  CreateSubscriptionInvoiceDto,
  SubscriptionInvoiceListQueryDto,
  UpdateSubscriptionDto,
} from "../../common/dto";
import { badRequest, conflict, notFound } from "../../common/errors";
import { NumberSequenceService } from "../../common/number-sequence.service";
import { OutboxService } from "../../common/outbox.service";
import { pageArgs, paginated } from "../../common/pagination";
import { TenantPrismaService } from "../../common/prisma/tenant-prisma.service";
import { addDays, formatDateOnly, parseDateOnly } from "../../common/utils";

function money(value: Prisma.Decimal | string | number): string {
  return new Prisma.Decimal(value).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP).toFixed(2);
}

function presentPlan(plan: Plan) {
  return { ...plan, priceMonthly: money(plan.priceMonthly) };
}

function presentInvoice(invoice: SubscriptionInvoice) {
  return { ...invoice, amount: money(invoice.amount) };
}

@Injectable()
export class SubscriptionsService {
  constructor(
    private readonly tenantPrisma: TenantPrismaService,
    private readonly audit: AuditService,
    private readonly numbers: NumberSequenceService,
    private readonly outbox: OutboxService,
  ) {}

  async listPlans(user: AuthUser) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const plans = await tx.plan.findMany({ orderBy: [{ priceMonthly: "asc" }, { name: "asc" }] });
      return plans.map(presentPlan);
    });
  }

  async createPlan(user: AuthUser, input: CreatePlanDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const code = input.code.toUpperCase();
      const existing = await tx.plan.findUnique({ where: { code } });
      if (existing) throw conflict("PLAN_CODE_TAKEN", `A plan with code ${code} already exists`);
      const plan = await tx.plan.create({
        data: {
          name: input.name,
          code,
          description: input.description ?? null,
          employeeLimit: input.employeeLimit,
          storageLimitMb: input.storageLimitMb,
          priceMonthly: input.priceMonthly,
          features: input.features,
          isActive: input.isActive,
        },
      });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "billing_plan.created",
        entityType: "Plan",
        entityId: plan.id,
        after: {
          name: plan.name,
          code: plan.code,
          employeeLimit: plan.employeeLimit,
          storageLimitMb: plan.storageLimitMb,
          priceMonthly: money(plan.priceMonthly),
          isActive: plan.isActive,
        },
      });
      return presentPlan(plan);
    });
  }

  private async usageCounts(tx: Prisma.TransactionClient, tenantId: string) {
    const [activeMemberships, activeEmployees] = await Promise.all([
      tx.membership.count({ where: { tenantId, status: "ACTIVE" } }),
      tx.employee.count({ where: { tenantId, deletedAt: null, status: { not: "TERMINATED" } } }),
    ]);
    return { activeMemberships, activeEmployees };
  }

  async getSubscription(user: AuthUser) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const subscription = await tx.subscription.findFirst({
        where: { tenantId: user.tenantId },
        orderBy: { createdAt: "desc" },
      });
      const plan = subscription ? await tx.plan.findUnique({ where: { id: subscription.planId } }) : null;
      const usage = await this.usageCounts(tx, user.tenantId);
      return {
        subscription: subscription
          ? {
              ...subscription,
              seatsUsed: usage.activeMemberships,
              seatsRemaining: Math.max(0, subscription.seats - usage.activeMemberships),
            }
          : null,
        plan: plan ? presentPlan(plan) : null,
        usage,
      };
    });
  }

  async updateSubscription(user: AuthUser, input: UpdateSubscriptionDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const existing = await tx.subscription.findFirst({
        where: { tenantId: user.tenantId },
        orderBy: { createdAt: "desc" },
      });
      const plan = await tx.plan.findUnique({ where: { id: input.planId } });
      if (!plan || (!plan.isActive && plan.id !== existing?.planId)) {
        throw badRequest("INVALID_PLAN", "Plan not found or inactive");
      }
      const usage = await this.usageCounts(tx, user.tenantId);
      if (input.seats !== undefined && input.seats < usage.activeMemberships) {
        throw conflict(
          "SEATS_BELOW_ACTIVE_MEMBERS",
          `Seats (${input.seats}) cannot be lower than active members (${usage.activeMemberships})`,
        );
      }
      if ((!existing || existing.planId !== plan.id) && usage.activeEmployees > plan.employeeLimit) {
        throw conflict(
          "PLAN_EMPLOYEE_LIMIT_EXCEEDED",
          `Plan ${plan.code} allows ${plan.employeeLimit} employees but workspace has ${usage.activeEmployees}`,
        );
      }
      const seats = Math.max(input.seats ?? existing?.seats ?? 0, usage.activeMemberships, 1);
      const billingCycle = input.billingCycle ?? existing?.billingCycle ?? "MONTHLY";
      const status = input.status ?? existing?.status ?? "ACTIVE";
      const now = new Date();
      const cancelAt = status === "CANCELLED" ? (existing?.cancelAt ?? now) : null;
      const before = existing
        ? {
            planId: existing.planId,
            seats: existing.seats,
            billingCycle: existing.billingCycle,
            status: existing.status,
          }
        : null;
      const subscription: Subscription = existing
        ? await tx.subscription.update({
            where: { id: existing.id },
            data: { planId: plan.id, seats, billingCycle, status, cancelAt },
          })
        : await tx.subscription.create({
            data: {
              tenantId: user.tenantId,
              planId: plan.id,
              status,
              seats,
              billingCycle,
              currentPeriodStart: now,
              currentPeriodEnd: addDays(now, billingCycle === "ANNUAL" ? 365 : 30),
              cancelAt,
            },
          });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: existing ? "subscription.updated" : "subscription.created",
        entityType: "Subscription",
        entityId: subscription.id,
        before: before ?? undefined,
        after: { planId: subscription.planId, planCode: plan.code, seats: subscription.seats, billingCycle: subscription.billingCycle, status: subscription.status },
      });
      await this.outbox.emit(tx, {
        tenantId: user.tenantId,
        aggregateType: "Subscription",
        aggregateId: subscription.id,
        eventType: "subscription.updated",
        payload: {
          subscriptionId: subscription.id,
          planId: plan.id,
          planCode: plan.code,
          seats: subscription.seats,
          billingCycle: subscription.billingCycle,
          status: subscription.status,
        },
      });
      return {
        subscription: {
          ...subscription,
          seatsUsed: usage.activeMemberships,
          seatsRemaining: Math.max(0, subscription.seats - usage.activeMemberships),
        },
        plan: presentPlan(plan),
        usage,
      };
    });
  }

  async listInvoices(user: AuthUser, query: SubscriptionInvoiceListQueryDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const { skip, take, page, pageSize } = pageArgs(query);
      const where: Prisma.SubscriptionInvoiceWhereInput = {
        tenantId: user.tenantId,
        ...(query.status ? { status: query.status as never } : {}),
      };
      const [rows, total] = await Promise.all([
        tx.subscriptionInvoice.findMany({ where, orderBy: { createdAt: "desc" }, skip, take }),
        tx.subscriptionInvoice.count({ where }),
      ]);
      return paginated(rows.map(presentInvoice), total, page, pageSize);
    });
  }

  async getInvoice(user: AuthUser, id: string) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const invoice = await tx.subscriptionInvoice.findUnique({ where: { id } });
      if (!invoice || invoice.tenantId !== user.tenantId) {
        throw notFound("INVOICE_NOT_FOUND", "Invoice not found");
      }
      return presentInvoice(invoice);
    });
  }

  async generateInvoice(user: AuthUser, input: CreateSubscriptionInvoiceDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const subscription = await tx.subscription.findFirst({
        where: { tenantId: user.tenantId },
        orderBy: { createdAt: "desc" },
      });
      if (!subscription) throw notFound("SUBSCRIPTION_NOT_FOUND", "No subscription exists for this workspace");
      if (subscription.status === "CANCELLED") {
        throw conflict("SUBSCRIPTION_CANCELLED", "Cancelled subscriptions cannot be invoiced");
      }
      const plan = await tx.plan.findUnique({ where: { id: subscription.planId } });
      if (!plan) throw notFound("PLAN_NOT_FOUND", "Subscription plan not found");
      const tenant = await tx.tenant.findUnique({ where: { id: user.tenantId } });
      const currency = tenant?.currency ?? "USD";
      const multiplier = subscription.billingCycle === "ANNUAL" ? 12 : 1;
      const amount = new Prisma.Decimal(plan.priceMonthly)
        .mul(subscription.seats)
        .mul(multiplier)
        .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
      const dueDate = input.dueDate
        ? parseDateOnly(input.dueDate)
        : parseDateOnly(formatDateOnly(subscription.currentPeriodEnd));
      const number = await this.numbers.next(tx, user.tenantId, "subscription_invoice", "INV-", 5);
      const invoice = await tx.subscriptionInvoice.create({
        data: {
          tenantId: user.tenantId,
          subscriptionId: subscription.id,
          number,
          amount,
          currency,
          status: "OPEN",
          dueDate,
        },
      });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "subscription_invoice.issued",
        entityType: "SubscriptionInvoice",
        entityId: invoice.id,
        after: { number, amount: money(amount), currency, dueDate: formatDateOnly(dueDate), subscriptionId: subscription.id },
      });
      await this.outbox.emit(tx, {
        tenantId: user.tenantId,
        aggregateType: "SubscriptionInvoice",
        aggregateId: invoice.id,
        eventType: "billing.invoice.issued",
        payload: { invoiceId: invoice.id, number, amount: money(amount), currency, dueDate: formatDateOnly(dueDate) },
      });
      return presentInvoice(invoice);
    });
  }

  async payInvoice(user: AuthUser, id: string) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const invoice = await tx.subscriptionInvoice.findUnique({ where: { id } });
      if (!invoice || invoice.tenantId !== user.tenantId) {
        throw notFound("INVOICE_NOT_FOUND", "Invoice not found");
      }
      if (invoice.status === "PAID") throw conflict("INVOICE_ALREADY_PAID", "Invoice is already paid");
      if (invoice.status === "VOID") throw conflict("INVOICE_VOID", "Void invoices cannot be paid");
      const paidAt = new Date();
      const updated = await tx.subscriptionInvoice.update({
        where: { id },
        data: { status: "PAID", paidAt },
      });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "subscription_invoice.paid",
        entityType: "SubscriptionInvoice",
        entityId: id,
        before: { status: invoice.status, paidAt: invoice.paidAt },
        after: { status: updated.status, paidAt },
      });
      await this.outbox.emit(tx, {
        tenantId: user.tenantId,
        aggregateType: "SubscriptionInvoice",
        aggregateId: id,
        eventType: "billing.invoice.paid",
        payload: { invoiceId: id, number: invoice.number, amount: money(invoice.amount), currency: invoice.currency },
      });
      return presentInvoice(updated);
    });
  }

  async voidInvoice(user: AuthUser, id: string) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const invoice = await tx.subscriptionInvoice.findUnique({ where: { id } });
      if (!invoice || invoice.tenantId !== user.tenantId) {
        throw notFound("INVOICE_NOT_FOUND", "Invoice not found");
      }
      if (invoice.status === "PAID") throw conflict("INVOICE_PAID", "Paid invoices cannot be voided");
      if (invoice.status === "VOID") throw conflict("INVOICE_ALREADY_VOID", "Invoice is already void");
      const updated = await tx.subscriptionInvoice.update({ where: { id }, data: { status: "VOID" } });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "subscription_invoice.voided",
        entityType: "SubscriptionInvoice",
        entityId: id,
        before: { status: invoice.status },
        after: { status: updated.status },
      });
      return presentInvoice(updated);
    });
  }
}
