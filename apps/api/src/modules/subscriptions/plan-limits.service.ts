import { Injectable } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { conflict } from "../../common/errors";

@Injectable()
export class PlanLimitsService {
  async activeUsage(tx: Prisma.TransactionClient, tenantId: string) {
    const [activeMemberships, activeEmployees] = await Promise.all([
      tx.membership.count({ where: { tenantId, status: "ACTIVE" } }),
      tx.employee.count({ where: { tenantId, deletedAt: null, status: { not: "TERMINATED" } } }),
    ]);
    return { activeMemberships, activeEmployees };
  }

  async subscriptionWithPlan(tx: Prisma.TransactionClient, tenantId: string) {
    const subscription = await tx.subscription.findFirst({
      where: { tenantId },
      orderBy: { createdAt: "desc" },
    });
    const plan = subscription ? await tx.plan.findUnique({ where: { id: subscription.planId } }) : null;
    return { subscription, plan };
  }

  private async lockLatestSubscription(tx: Prisma.TransactionClient, tenantId: string): Promise<void> {
    await tx.$queryRaw`
      SELECT "id" FROM "subscriptions"
      WHERE "tenantId" = CAST(${tenantId} AS uuid)
      ORDER BY "createdAt" DESC
      LIMIT 1
      FOR UPDATE
    `;
  }

  async assertCanAddEmployee(tx: Prisma.TransactionClient, tenantId: string): Promise<void> {
    await this.lockLatestSubscription(tx, tenantId);
    const { subscription, plan } = await this.subscriptionWithPlan(tx, tenantId);
    if (!subscription || !plan) return;
    const { activeEmployees } = await this.activeUsage(tx, tenantId);
    if (activeEmployees >= plan.employeeLimit) {
      throw conflict(
        "PLAN_EMPLOYEE_LIMIT_EXCEEDED",
        `Plan ${plan.code} allows ${plan.employeeLimit} employees; upgrade the plan to add more`,
      );
    }
  }

  async assertCanAddMember(tx: Prisma.TransactionClient, tenantId: string): Promise<void> {
    await this.lockLatestSubscription(tx, tenantId);
    const { subscription } = await this.subscriptionWithPlan(tx, tenantId);
    if (!subscription) return;
    const { activeMemberships } = await this.activeUsage(tx, tenantId);
    if (activeMemberships >= subscription.seats) {
      throw conflict(
        "PLAN_SEAT_LIMIT_EXCEEDED",
        `Subscription allows ${subscription.seats} seats; increase seats or remove a member`,
      );
    }
  }
}
