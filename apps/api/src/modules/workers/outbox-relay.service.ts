import { Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { OutboxStatus, type OutboxEvent, type Prisma } from "@prisma/client";
import { PrismaService } from "../../common/prisma/prisma.service";
import { TenantPrismaService } from "../../common/prisma/tenant-prisma.service";
import { QueueProducerService } from "./queue-producer.service";
import type { EmailJobData, OutboxEventJobData } from "./worker.types";

const MAX_ERROR_LENGTH = 2_000;

interface ClaimedEvent {
  id: string;
  tenantId: string;
  aggregateType: string;
  aggregateId: string;
  eventType: string;
  payload: Prisma.JsonValue;
  previousAttempts: number;
  attempts: number;
}

@Injectable()
export class OutboxRelayService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(OutboxRelayService.name);
  private readonly pollIntervalMs: number;
  private readonly batchSize: number;
  private readonly leaseMs: number;
  private readonly maxAttempts: number;
  private readonly retryBaseMs: number;
  private readonly retryMaxMs: number;
  private timer: NodeJS.Timeout | null = null;
  private inFlight: Promise<void> | null = null;
  private stopping = false;
  private lastRedisWarningAt = 0;

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly tenantPrisma: TenantPrismaService,
    private readonly queues: QueueProducerService,
  ) {
    this.pollIntervalMs = this.readPositiveInt("OUTBOX_POLL_INTERVAL_MS", 1_000);
    this.batchSize = this.readPositiveInt("OUTBOX_BATCH_SIZE", 25);
    this.leaseMs = this.readPositiveInt("OUTBOX_LEASE_MS", 60_000);
    this.maxAttempts = this.readPositiveInt("OUTBOX_MAX_ATTEMPTS", 5);
    this.retryBaseMs = this.readPositiveInt("OUTBOX_RETRY_BASE_MS", 5_000);
    this.retryMaxMs = this.readPositiveInt("OUTBOX_RETRY_MAX_MS", 300_000);
  }

  onApplicationBootstrap(): void {
    this.logger.log(
      `Outbox relay starting pollIntervalMs=${this.pollIntervalMs} batchSize=${this.batchSize} leaseMs=${this.leaseMs} maxAttempts=${this.maxAttempts}`,
    );
    this.schedule(0);
  }

  async onApplicationShutdown(): Promise<void> {
    this.stopping = true;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.inFlight) {
      await this.inFlight.catch(() => undefined);
    }
  }

  private schedule(delayMs: number): void {
    if (this.stopping) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      if (this.stopping) return;
      this.inFlight = this.tick()
        .catch((error: unknown) => {
          this.logger.error(`Outbox relay tick failed: ${this.errorMessage(error)}`);
        })
        .finally(() => {
          this.inFlight = null;
          if (!this.stopping) this.schedule(this.pollIntervalMs);
        });
    }, delayMs);
  }

  private async tick(): Promise<void> {
    if (!(await this.queues.isRedisAvailable())) {
      const now = Date.now();
      if (now - this.lastRedisWarningAt >= 30_000) {
        this.lastRedisWarningAt = now;
        this.logger.warn("Redis unavailable; leaving outbox events pending until it recovers");
      }
      return;
    }

    const tenants = await this.prisma.tenant.findMany({
      where: { deletedAt: null },
      select: { id: true },
      orderBy: { createdAt: "asc" },
    });
    for (const tenant of tenants) {
      if (this.stopping) break;
      const claimed = await this.claimTenantEvents(tenant.id);
      if (claimed.length === 0) continue;
      this.logger.debug(`Claimed ${claimed.length} outbox event(s) for tenant ${tenant.id}`);
      for (const event of claimed) {
        if (this.stopping) break;
        await this.processClaimedEvent(event);
      }
    }
  }

  private async claimTenantEvents(tenantId: string): Promise<ClaimedEvent[]> {
    const now = new Date();
    const leaseUntil = new Date(now.getTime() + this.leaseMs);
    return this.tenantPrisma.run(tenantId, async (tx) => {
      const events = await tx.outboxEvent.findMany({
        where: {
          tenantId,
          status: { in: [OutboxStatus.PENDING, OutboxStatus.PROCESSING] },
          availableAt: { lte: now },
        },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        take: this.batchSize,
      });
      const claimed: ClaimedEvent[] = [];
      for (const event of events) {
        if (event.attempts >= this.maxAttempts) {
          await tx.outboxEvent.updateMany({
            where: {
              id: event.id,
              tenantId,
              status: event.status,
              attempts: event.attempts,
            },
            data: {
              status: OutboxStatus.FAILED,
              lastError: "Maximum outbox delivery attempts exceeded",
            },
          });
          continue;
        }
        const result = await tx.outboxEvent.updateMany({
          where: {
            id: event.id,
            tenantId,
            status: event.status,
            attempts: event.attempts,
            availableAt: { lte: now },
          },
          data: {
            status: OutboxStatus.PROCESSING,
            attempts: { increment: 1 },
            availableAt: leaseUntil,
          },
        });
        if (result.count === 1) {
          claimed.push(this.toClaimedEvent(event));
        }
      }
      return claimed;
    });
  }

  private toClaimedEvent(event: OutboxEvent): ClaimedEvent {
    if (!event.tenantId) {
      throw new Error(`Outbox event ${event.id} is missing tenantId`);
    }
    return {
      id: event.id,
      tenantId: event.tenantId,
      aggregateType: event.aggregateType,
      aggregateId: event.aggregateId,
      eventType: event.eventType,
      payload: event.payload,
      previousAttempts: event.attempts,
      attempts: event.attempts + 1,
    };
  }

  private async processClaimedEvent(event: ClaimedEvent): Promise<void> {
    try {
      await this.publish(event);
    } catch (error: unknown) {
      await this.recordFailure(event, error);
      return;
    }
    try {
      const result = await this.tenantPrisma.run(event.tenantId, (tx) =>
        tx.outboxEvent.updateMany({
          where: {
            id: event.id,
            tenantId: event.tenantId,
            status: OutboxStatus.PROCESSING,
            attempts: event.attempts,
          },
          data: {
            status: OutboxStatus.PROCESSED,
            processedAt: new Date(),
            lastError: null,
          },
        }),
      );
      if (result.count === 0) {
        this.logger.warn(`Outbox event ${event.id} was already claimed or processed by another worker`);
      }
    } catch (error: unknown) {
      this.logger.error(
        `Outbox event ${event.id} was enqueued but could not be marked processed; lease expiry will recover: ${this.errorMessage(error)}`,
      );
    }
  }

  private async publish(event: ClaimedEvent): Promise<void> {
    const jobId = `outbox-${event.id}`;
    if (event.eventType === "EMAIL_SEND") {
      const data = this.buildDirectEmailJob(event);
      await this.queues.enqueueEmail(jobId, "direct", data);
      return;
    }
    if (event.eventType === "notification.email.requested") {
      const data = this.buildNotificationEmailJob(event);
      await this.queues.enqueueEmail(jobId, "notification", data);
      return;
    }
    const data: OutboxEventJobData = {
      outboxEventId: event.id,
      tenantId: event.tenantId,
      aggregateType: event.aggregateType,
      aggregateId: event.aggregateId,
      eventType: event.eventType,
      payload: event.payload,
    };
    await this.queues.enqueueEvent(jobId, event.eventType, data);
  }

  private buildDirectEmailJob(event: ClaimedEvent): EmailJobData {
    const payload = this.objectPayload(event);
    const html = this.optionalString(payload, "html", event);
    return {
      kind: "direct",
      outboxEventId: event.id,
      tenantId: event.tenantId,
      message: {
        to: this.requiredString(payload, "to", event),
        subject: this.requiredString(payload, "subject", event),
        text: this.requiredString(payload, "text", event),
        ...(html !== undefined ? { html } : {}),
      },
    };
  }

  private buildNotificationEmailJob(event: ClaimedEvent): EmailJobData {
    const payload = this.objectPayload(event);
    return {
      kind: "notification",
      outboxEventId: event.id,
      tenantId: event.tenantId,
      notificationId: this.optionalString(payload, "notificationId", event) ?? null,
      userId: this.requiredString(payload, "userId", event),
      category: this.requiredString(payload, "category", event),
      title: this.requiredString(payload, "title", event),
      body: this.requiredString(payload, "body", event),
      link: this.optionalString(payload, "link", event) ?? null,
    };
  }

  private objectPayload(event: ClaimedEvent): Record<string, unknown> {
    if (typeof event.payload !== "object" || event.payload === null || Array.isArray(event.payload)) {
      throw new Error(`Outbox event ${event.id} (${event.eventType}) payload must be a JSON object`);
    }
    return event.payload as Record<string, unknown>;
  }

  private requiredString(payload: Record<string, unknown>, key: string, event: ClaimedEvent): string {
    const value = payload[key];
    if (typeof value !== "string" || value.length === 0) {
      throw new Error(`Outbox event ${event.id} (${event.eventType}) payload.${key} must be a non-empty string`);
    }
    return value;
  }

  private optionalString(payload: Record<string, unknown>, key: string, event: ClaimedEvent): string | undefined {
    const value = payload[key];
    if (value === undefined || value === null) return undefined;
    if (typeof value !== "string") {
      throw new Error(`Outbox event ${event.id} (${event.eventType}) payload.${key} must be a string when present`);
    }
    return value.length > 0 ? value : undefined;
  }

  private async recordFailure(event: ClaimedEvent, error: unknown): Promise<void> {
    const message = this.errorMessage(error).slice(0, MAX_ERROR_LENGTH);
    try {
      const redisAvailable = await this.queues.isRedisAvailable();
      if (!redisAvailable) {
        const result = await this.tenantPrisma.run(event.tenantId, (tx) =>
          tx.outboxEvent.updateMany({
            where: {
              id: event.id,
              tenantId: event.tenantId,
              status: OutboxStatus.PROCESSING,
              attempts: event.attempts,
            },
            data: {
              status: OutboxStatus.PENDING,
              attempts: event.previousAttempts,
              availableAt: new Date(Date.now() + this.retryBaseMs),
              lastError: message,
            },
          }),
        );
        this.logger.warn(
          `Outbox event ${event.id} could not be published because Redis is unavailable (rollback=${result.count}): ${message}`,
        );
        return;
      }

      if (event.attempts >= this.maxAttempts) {
        await this.tenantPrisma.run(event.tenantId, (tx) =>
          tx.outboxEvent.updateMany({
            where: {
              id: event.id,
              tenantId: event.tenantId,
              status: OutboxStatus.PROCESSING,
              attempts: event.attempts,
            },
            data: {
              status: OutboxStatus.FAILED,
              lastError: message,
            },
          }),
        );
        this.logger.error(
          `Outbox event ${event.id} (${event.eventType}) permanently failed after ${event.attempts} attempt(s): ${message}`,
        );
        return;
      }

      const delayMs = Math.min(
        this.retryMaxMs,
        this.retryBaseMs * 2 ** Math.max(0, event.attempts - 1),
      );
      await this.tenantPrisma.run(event.tenantId, (tx) =>
        tx.outboxEvent.updateMany({
          where: {
            id: event.id,
            tenantId: event.tenantId,
            status: OutboxStatus.PROCESSING,
            attempts: event.attempts,
          },
          data: {
            status: OutboxStatus.PENDING,
            availableAt: new Date(Date.now() + delayMs),
            lastError: message,
          },
        }),
      );
      this.logger.warn(
        `Outbox event ${event.id} (${event.eventType}) failed attempt ${event.attempts}/${this.maxAttempts}; retrying in ${delayMs}ms: ${message}`,
      );
    } catch (updateError: unknown) {
      this.logger.error(
        `Outbox event ${event.id} failure could not be recorded; lease expiry will recover: ${this.errorMessage(updateError)}`,
      );
    }
  }

  private errorMessage(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
  }

  private readPositiveInt(key: string, fallback: number): number {
    const raw = this.config.get<string>(key);
    if (raw === undefined || raw === "") return fallback;
    const value = Number(raw);
    if (!Number.isFinite(value) || value <= 0 || !Number.isInteger(value)) {
      throw new Error(`${key} must be a positive integer`);
    }
    return value;
  }
}
