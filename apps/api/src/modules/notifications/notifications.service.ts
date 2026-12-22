import { Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { notificationCategories } from "@hrms/contracts";
import { AuditService } from "../../common/audit.service";
import type { AuthUser } from "../../common/decorators";
import type {
  NotificationListQueryDto,
  SendNotificationDto,
  UpdateNotificationPreferencesDto,
} from "../../common/dto";
import { badRequest, notFound } from "../../common/errors";
import { OutboxService } from "../../common/outbox.service";
import { pageArgs, paginated } from "../../common/pagination";
import { TenantPrismaService } from "../../common/prisma/tenant-prisma.service";

export interface DeliverNotificationInput {
  tenantId: string;
  userId: string;
  category: (typeof notificationCategories)[number];
  title: string;
  body: string;
  link?: string | null;
}

export interface DeliveryResult {
  notificationId: string | null;
  inAppCreated: boolean;
  emailQueued: boolean;
}

@Injectable()
export class NotificationsService {
  constructor(
    private readonly tenantPrisma: TenantPrismaService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
  ) {}

  async deliver(tx: Prisma.TransactionClient, input: DeliverNotificationInput): Promise<DeliveryResult> {
    const preference = await tx.notificationPreference.findUnique({
      where: {
        tenantId_userId_category: {
          tenantId: input.tenantId,
          userId: input.userId,
          category: input.category,
        },
      },
    });
    const inAppEnabled = preference?.inAppEnabled ?? true;
    const emailEnabled = preference?.emailEnabled ?? true;
    let notificationId: string | null = null;
    if (inAppEnabled) {
      const notification = await tx.notification.create({
        data: {
          tenantId: input.tenantId,
          userId: input.userId,
          type: input.category,
          title: input.title,
          body: input.body,
          link: input.link ?? null,
        },
      });
      notificationId = notification.id;
    }
    if (emailEnabled) {
      await this.outbox.emit(tx, {
        tenantId: input.tenantId,
        aggregateType: "Notification",
        aggregateId: notificationId ?? input.userId,
        eventType: "notification.email.requested",
        payload: {
          notificationId,
          userId: input.userId,
          category: input.category,
          title: input.title,
          body: input.body,
          link: input.link ?? null,
        },
      });
    }
    return { notificationId, inAppCreated: inAppEnabled, emailQueued: emailEnabled };
  }

  async list(user: AuthUser, query: NotificationListQueryDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const { skip, take, page, pageSize } = pageArgs(query);
      const where: Prisma.NotificationWhereInput = {
        tenantId: user.tenantId,
        userId: user.userId,
        ...(query.unreadOnly ? { readAt: null } : {}),
      };
      const [rows, total] = await Promise.all([
        tx.notification.findMany({ where, orderBy: { createdAt: "desc" }, skip, take }),
        tx.notification.count({ where }),
      ]);
      return paginated(rows, total, page, pageSize);
    });
  }

  async unreadCount(user: AuthUser) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const count = await tx.notification.count({
        where: { tenantId: user.tenantId, userId: user.userId, readAt: null },
      });
      return { unreadCount: count };
    });
  }

  async getOne(user: AuthUser, id: string) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const notification = await tx.notification.findUnique({ where: { id } });
      if (!notification || notification.tenantId !== user.tenantId || notification.userId !== user.userId) {
        throw notFound("NOTIFICATION_NOT_FOUND", "Notification not found");
      }
      return notification;
    });
  }

  async markRead(user: AuthUser, id: string) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const notification = await tx.notification.findUnique({ where: { id } });
      if (!notification || notification.tenantId !== user.tenantId || notification.userId !== user.userId) {
        throw notFound("NOTIFICATION_NOT_FOUND", "Notification not found");
      }
      if (notification.readAt) return notification;
      return tx.notification.update({ where: { id }, data: { readAt: new Date() } });
    });
  }

  async markAllRead(user: AuthUser) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const result = await tx.notification.updateMany({
        where: { tenantId: user.tenantId, userId: user.userId, readAt: null },
        data: { readAt: new Date() },
      });
      return { updated: result.count };
    });
  }

  async remove(user: AuthUser, id: string) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const notification = await tx.notification.findUnique({ where: { id } });
      if (!notification || notification.tenantId !== user.tenantId || notification.userId !== user.userId) {
        throw notFound("NOTIFICATION_NOT_FOUND", "Notification not found");
      }
      await tx.notification.delete({ where: { id } });
      return { deleted: true };
    });
  }

  private async getPreferencesInTx(tx: Prisma.TransactionClient, tenantId: string, userId: string) {
    const rows = await tx.notificationPreference.findMany({ where: { tenantId, userId } });
    const byCategory = new Map(rows.map((row) => [row.category, row]));
    return notificationCategories.map((category) => {
      const row = byCategory.get(category);
      return {
        category,
        emailEnabled: row?.emailEnabled ?? true,
        inAppEnabled: row?.inAppEnabled ?? true,
        updatedAt: row?.updatedAt ?? null,
      };
    });
  }

  async getPreferences(user: AuthUser) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      return { preferences: await this.getPreferencesInTx(tx, user.tenantId, user.userId) };
    });
  }

  async updatePreferences(user: AuthUser, input: UpdateNotificationPreferencesDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      for (const preference of input.preferences) {
        await tx.notificationPreference.upsert({
          where: {
            tenantId_userId_category: {
              tenantId: user.tenantId,
              userId: user.userId,
              category: preference.category,
            },
          },
          update: { emailEnabled: preference.emailEnabled, inAppEnabled: preference.inAppEnabled },
          create: {
            tenantId: user.tenantId,
            userId: user.userId,
            category: preference.category,
            emailEnabled: preference.emailEnabled,
            inAppEnabled: preference.inAppEnabled,
          },
        });
      }
      return { preferences: await this.getPreferencesInTx(tx, user.tenantId, user.userId) };
    });
  }

  async send(user: AuthUser, input: SendNotificationDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const requestedUserIds = input.userIds ? [...new Set(input.userIds)] : null;
      const memberships = await tx.membership.findMany({
        where: {
          tenantId: user.tenantId,
          status: "ACTIVE",
          ...(requestedUserIds ? { userId: { in: requestedUserIds } } : {}),
        },
        select: { userId: true },
      });
      const recipientIds = [...new Set(memberships.map((membership) => membership.userId))];
      if (requestedUserIds) {
        const found = new Set(recipientIds);
        const missing = requestedUserIds.filter((userId) => !found.has(userId));
        if (missing.length > 0) {
          throw badRequest("INVALID_RECIPIENTS", "One or more recipients are not active members of this workspace", {
            userIds: missing,
          });
        }
      }
      let inAppCreated = 0;
      let emailQueued = 0;
      for (const userId of recipientIds) {
        const result = await this.deliver(tx, {
          tenantId: user.tenantId,
          userId,
          category: input.category,
          title: input.title,
          body: input.body,
          link: input.link ?? null,
        });
        if (result.inAppCreated) inAppCreated += 1;
        if (result.emailQueued) emailQueued += 1;
      }
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "notification.sent",
        entityType: "Notification",
        metadata: { category: input.category, title: input.title, recipients: recipientIds.length },
        after: { recipients: recipientIds.length, inAppCreated, emailQueued },
      });
      return { recipients: recipientIds.length, inAppCreated, emailQueued };
    });
  }
}
