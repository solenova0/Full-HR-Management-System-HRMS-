import { Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Worker, type Job } from "bullmq";
import { QUEUES } from "@hrms/config";
import { buildRedisConnection, queuePrefix, workerConcurrency } from "./queue.config";
import type { OutboxEventJobData } from "./worker.types";

@Injectable()
export class EventProcessorService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(EventProcessorService.name);
  private worker: Worker<OutboxEventJobData, { handled: true }> | null = null;

  constructor(private readonly config: ConfigService) {}

  onApplicationBootstrap(): void {
    const connection = buildRedisConnection(this.config, "worker");
    const prefix = queuePrefix(this.config);
    const concurrency = workerConcurrency(this.config);
    this.worker = new Worker<OutboxEventJobData, { handled: true }>(
      QUEUES.OUTBOX,
      async (job) => this.process(job),
      { connection, prefix, concurrency },
    );
    this.worker.on("completed", (job) => {
      this.logger.debug(`Domain event job ${job.id ?? "unknown"} (${job.data.eventType}) handled`);
    });
    this.worker.on("failed", (job, error) => {
      const attempts = job?.opts.attempts ?? 1;
      this.logger.error(
        `Domain event job ${job?.id ?? "unknown"} failed on attempt ${job?.attemptsMade ?? 1}/${attempts}: ${error.message}`,
      );
    });
    this.worker.on("error", (error) => {
      this.logger.warn(`Domain event worker connection error: ${error.message}`);
    });
    this.logger.log(`Domain event worker started queue=${prefix}:${QUEUES.OUTBOX} concurrency=${concurrency}`);
  }

  async onApplicationShutdown(): Promise<void> {
    if (this.worker) {
      await this.worker.close();
      this.worker = null;
    }
  }

  private async process(job: Job<OutboxEventJobData>): Promise<{ handled: true }> {
    const data = job.data;
    this.logger.log(
      `Domain event ${data.eventType} aggregate=${data.aggregateType}:${data.aggregateId} tenant=${data.tenantId} outboxEvent=${data.outboxEventId}`,
    );
    return { handled: true };
  }
}
