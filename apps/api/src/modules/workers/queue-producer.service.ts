import { Injectable, Logger, OnApplicationShutdown } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { ConnectionOptions, JobsOptions } from "bullmq";
import { Queue } from "bullmq";
import Redis, { type RedisOptions } from "ioredis";
import { QUEUES } from "@hrms/config";
import { buildRedisConnection, queuePrefix } from "./queue.config";
import type { EmailJobData, OutboxEventJobData } from "./worker.types";

const EMAIL_JOB_OPTIONS: JobsOptions = {
  attempts: 5,
  backoff: { type: "exponential", delay: 5_000 },
  removeOnComplete: { age: 86_400, count: 5_000 },
  removeOnFail: { age: 604_800, count: 5_000 },
};

const EVENT_JOB_OPTIONS: JobsOptions = {
  attempts: 3,
  backoff: { type: "exponential", delay: 5_000 },
  removeOnComplete: { age: 86_400, count: 5_000 },
  removeOnFail: { age: 604_800, count: 5_000 },
};

@Injectable()
export class QueueProducerService implements OnApplicationShutdown {
  private readonly logger = new Logger(QueueProducerService.name);
  private readonly emailQueue: Queue<EmailJobData>;
  private readonly outboxQueue: Queue<OutboxEventJobData>;
  private healthClient: Redis | null = null;

  constructor(private readonly config: ConfigService) {
    const connection: ConnectionOptions = buildRedisConnection(this.config, "producer");
    const prefix = queuePrefix(this.config);
    this.emailQueue = new Queue<EmailJobData>(QUEUES.EMAIL, { connection, prefix });
    this.outboxQueue = new Queue<OutboxEventJobData>(QUEUES.OUTBOX, { connection, prefix });
    this.emailQueue.on("error", (error) => {
      this.logger.warn(`Email queue error: ${error.message}`);
    });
    this.outboxQueue.on("error", (error) => {
      this.logger.warn(`Outbox queue error: ${error.message}`);
    });
  }

  async enqueueEmail(jobId: string, name: string, data: EmailJobData): Promise<void> {
    await this.addIdempotent(this.emailQueue, jobId, name, data, EMAIL_JOB_OPTIONS);
  }

  async enqueueEvent(jobId: string, name: string, data: OutboxEventJobData): Promise<void> {
    await this.addIdempotent(this.outboxQueue, jobId, name, data, EVENT_JOB_OPTIONS);
  }

  async isRedisAvailable(): Promise<boolean> {
    try {
      let client = this.healthClient;
      if (!client || client.status === "end") {
        client?.disconnect();
        client = this.createHealthClient();
        this.healthClient = client;
      }
      if (client.status === "wait") {
        await client.connect();
      }
      if (client.status !== "ready") {
        this.resetHealthClient();
        return false;
      }
      return (await client.ping()) === "PONG";
    } catch {
      this.resetHealthClient();
      return false;
    }
  }

  async onApplicationShutdown(): Promise<void> {
    this.resetHealthClient();
    await Promise.allSettled([this.emailQueue.close(), this.outboxQueue.close()]);
  }

  private createHealthClient(): Redis {
    const connection = buildRedisConnection(this.config, "producer") as RedisOptions;
    const client = new Redis({
      ...connection,
      lazyConnect: true,
      enableOfflineQueue: false,
      maxRetriesPerRequest: 1,
      connectTimeout: 1_500,
      retryStrategy: () => null,
    });
    client.on("error", () => undefined);
    return client;
  }

  private resetHealthClient(): void {
    if (!this.healthClient) return;
    this.healthClient.disconnect();
    this.healthClient = null;
  }

  private async addIdempotent(
    queue: Queue<any, any, string>,
    jobId: string,
    name: string,
    data: unknown,
    options: JobsOptions,
  ): Promise<void> {
    const existing = await queue.getJob(jobId);
    if (existing) {
      const state = await existing.getState();
      if (state === "failed" || state === "unknown") {
        await existing.remove();
      } else {
        return;
      }
    }
    await queue.add(name, data, { ...options, jobId });
  }
}
