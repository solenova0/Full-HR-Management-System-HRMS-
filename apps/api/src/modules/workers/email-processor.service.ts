import { Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Worker, type Job } from "bullmq";
import { APP_NAME, QUEUES } from "@hrms/config";
import { MailService } from "../../common/mail.service";
import { TenantPrismaService } from "../../common/prisma/tenant-prisma.service";
import { buildRedisConnection, queuePrefix, workerConcurrency } from "./queue.config";
import type { EmailJobData } from "./worker.types";

@Injectable()
export class EmailProcessorService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(EmailProcessorService.name);
  private worker: Worker<EmailJobData, { sent: true; to: string }> | null = null;

  constructor(
    private readonly config: ConfigService,
    private readonly mail: MailService,
    private readonly tenantPrisma: TenantPrismaService,
  ) {}

  onApplicationBootstrap(): void {
    const connection = buildRedisConnection(this.config, "worker");
    const prefix = queuePrefix(this.config);
    const concurrency = workerConcurrency(this.config);
    this.worker = new Worker<EmailJobData, { sent: true; to: string }>(
      QUEUES.EMAIL,
      async (job) => this.process(job),
      { connection, prefix, concurrency },
    );
    this.worker.on("completed", (job, result) => {
      this.logger.debug(`Email job ${job.id ?? "unknown"} completed (to=${result.to})`);
    });
    this.worker.on("failed", (job, error) => {
      const attempts = job?.opts.attempts ?? 1;
      this.logger.error(
        `Email job ${job?.id ?? "unknown"} failed on attempt ${job?.attemptsMade ?? 1}/${attempts}: ${error.message}`,
      );
    });
    this.worker.on("error", (error) => {
      this.logger.warn(`Email worker connection error: ${error.message}`);
    });
    this.logger.log(`Email worker started queue=${prefix}:${QUEUES.EMAIL} concurrency=${concurrency}`);
  }

  async onApplicationShutdown(): Promise<void> {
    if (this.worker) {
      await this.worker.close();
      this.worker = null;
    }
  }

  private async process(job: Job<EmailJobData>): Promise<{ sent: true; to: string }> {
    const data = job.data;
    if (data.kind === "direct") {
      await this.mail.send(data.message);
      return { sent: true, to: data.message.to };
    }
    if (data.kind === "notification") {
      const recipient = await this.tenantPrisma.run(data.tenantId, (tx) =>
        tx.user.findUnique({
          where: { id: data.userId },
          select: { email: true, status: true },
        }),
      );
      if (!recipient || recipient.status !== "ACTIVE") {
        throw new Error(`Notification recipient ${data.userId} not found or inactive`);
      }
      const appUrl = (this.config.get<string>("APP_URL") ?? "http://localhost:3000").replace(/\/+$/, "");
      const link = data.link ? this.absoluteLink(appUrl, data.link) : null;
      const text = link ? `${data.body}\n\nView in ${APP_NAME}: ${link}` : data.body;
      await this.mail.send({
        to: recipient.email,
        subject: data.title,
        text,
      });
      return { sent: true, to: recipient.email };
    }
    const unknownKind: never = data;
    throw new Error(`Unsupported email job data: ${JSON.stringify(unknownKind)}`);
  }

  private absoluteLink(appUrl: string, link: string): string {
    if (/^https?:\/\//i.test(link)) return link;
    return `${appUrl}${link.startsWith("/") ? link : `/${link}`}`;
  }
}
