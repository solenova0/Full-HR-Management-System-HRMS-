import type { Prisma } from "@prisma/client";

export interface DirectEmailJobData {
  kind: "direct";
  outboxEventId: string;
  tenantId: string;
  message: {
    to: string;
    subject: string;
    text: string;
    html?: string;
  };
}

export interface NotificationEmailJobData {
  kind: "notification";
  outboxEventId: string;
  tenantId: string;
  notificationId: string | null;
  userId: string;
  category: string;
  title: string;
  body: string;
  link: string | null;
}

export type EmailJobData = DirectEmailJobData | NotificationEmailJobData;

export interface OutboxEventJobData {
  outboxEventId: string;
  tenantId: string;
  aggregateType: string;
  aggregateId: string;
  eventType: string;
  payload: Prisma.JsonValue;
}
