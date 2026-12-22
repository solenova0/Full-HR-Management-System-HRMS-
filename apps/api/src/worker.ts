import "reflect-metadata";
import { Logger } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { WorkerModule } from "./modules/workers/worker.module";

async function bootstrap(): Promise<void> {
  const logger = new Logger("WorkerBootstrap");
  const app = await NestFactory.createApplicationContext(WorkerModule, { bufferLogs: false });
  let shutdownPromise: Promise<void> | null = null;

  const shutdown = (signal: string): void => {
    if (shutdownPromise) return;
    logger.log(`Received ${signal}; shutting down worker gracefully`);
    const forceExit = setTimeout(() => {
      logger.error("Graceful shutdown timed out; forcing exit");
      process.exit(1);
    }, 15_000);
    forceExit.unref();
    shutdownPromise = app
      .close()
      .then(() => {
        clearTimeout(forceExit);
        logger.log("Worker stopped");
        process.exit(0);
      })
      .catch((error: unknown) => {
        clearTimeout(forceExit);
        logger.error(
          "Worker shutdown failed",
          error instanceof Error ? error.stack : String(error),
        );
        process.exit(1);
      });
  };

  process.once("SIGTERM", () => shutdown("SIGTERM"));
  process.once("SIGINT", () => shutdown("SIGINT"));
  process.on("unhandledRejection", (reason: unknown) => {
    logger.error(
      "Unhandled rejection in worker",
      reason instanceof Error ? reason.stack : String(reason),
    );
  });
  logger.log("Worker runtime started");
}

bootstrap().catch((error: unknown) => {
  const logger = new Logger("WorkerBootstrap");
  logger.error("Failed to start worker", error instanceof Error ? error.stack : String(error));
  process.exit(1);
});
