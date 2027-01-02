import type { ConfigService } from "@nestjs/config";
import { QUEUES } from "@hrms/config";
import { Queue } from "bullmq";
import { QueueProducerService } from "./queue-producer.service";

jest.mock("bullmq", () => ({ Queue: jest.fn() }));

interface FakeJob {
  getState: jest.Mock;
  remove: jest.Mock;
}

interface FakeQueue {
  name: string;
  options: { connection: Record<string, unknown>; prefix: string };
  on: jest.Mock;
  getJob: jest.Mock;
  add: jest.Mock;
  close: jest.Mock;
}

interface FakeRedis {
  status: string;
  connect: jest.Mock;
  ping: jest.Mock;
  disconnect: jest.Mock;
  on: jest.Mock;
}

function config(values: Record<string, string> = {}): ConfigService {
  return { get: jest.fn((key: string) => values[key]) } as unknown as ConfigService;
}

function makeService(values: Record<string, string> = {}) {
  const queues: FakeQueue[] = [];
  (Queue as unknown as jest.Mock).mockImplementation((name: string, options: FakeQueue["options"]) => {
    const queue: FakeQueue = {
      name,
      options,
      on: jest.fn(),
      getJob: jest.fn().mockResolvedValue(undefined),
      add: jest.fn().mockResolvedValue(undefined),
      close: jest.fn().mockResolvedValue(undefined),
    };
    queues.push(queue);
    return queue;
  });
  const service = new QueueProducerService(config(values));
  return {
    service,
    emailQueue: queues.find((queue) => queue.name === QUEUES.EMAIL)!,
    outboxQueue: queues.find((queue) => queue.name === QUEUES.OUTBOX)!,
  };
}

function fakeJob(state: string): FakeJob {
  return { getState: jest.fn().mockResolvedValue(state), remove: jest.fn().mockResolvedValue(undefined) };
}

function fakeRedis(status: string, pingResult: unknown = "PONG"): FakeRedis {
  return {
    status,
    connect: jest.fn().mockImplementation(async () => {
      return undefined;
    }),
    ping: jest.fn().mockImplementation(async () => {
      if (pingResult instanceof Error) throw pingResult;
      return pingResult;
    }),
    disconnect: jest.fn(),
    on: jest.fn(),
  };
}

describe("QueueProducerService", () => {
  it("creates email and outbox queues using configured Redis and prefix", () => {
    const { emailQueue, outboxQueue } = makeService({
      REDIS_URL: "redis://redis.internal:6380/2",
      QUEUE_PREFIX: "staging",
    });

    expect(emailQueue.name).toBe(QUEUES.EMAIL);
    expect(outboxQueue.name).toBe(QUEUES.OUTBOX);
    expect(emailQueue.options).toEqual({
      connection: {
        host: "redis.internal",
        port: 6380,
        db: 2,
        enableReadyCheck: false,
        maxRetriesPerRequest: 1,
        enableOfflineQueue: false,
        connectTimeout: 3_000,
      },
      prefix: "staging",
    });
    expect(emailQueue.on).toHaveBeenCalledWith("error", expect.any(Function));
    expect(outboxQueue.on).toHaveBeenCalledWith("error", expect.any(Function));
  });

  it("enqueues email jobs with idempotency ids and retry policy", async () => {
    const { service, emailQueue } = makeService();
    const data = {
      kind: "direct" as const,
      outboxEventId: "event-1",
      tenantId: "tenant-1",
      message: { to: "alex@example.com", subject: "Welcome", text: "Hello" },
    };

    await service.enqueueEmail("outbox-event-1", "direct", data);

    expect(emailQueue.getJob).toHaveBeenCalledWith("outbox-event-1");
    expect(emailQueue.add).toHaveBeenCalledWith("direct", data, {
      attempts: 5,
      backoff: { type: "exponential", delay: 5_000 },
      removeOnComplete: { age: 86_400, count: 5_000 },
      removeOnFail: { age: 604_800, count: 5_000 },
      jobId: "outbox-event-1",
    });
  });

  it("enqueues outbox event jobs on the event queue with event retry policy", async () => {
    const { service, outboxQueue } = makeService();
    const data = {
      outboxEventId: "event-2",
      tenantId: "tenant-1",
      aggregateType: "Employee",
      aggregateId: "employee-1",
      eventType: "employee.created",
      payload: { employeeId: "employee-1" },
    };

    await service.enqueueEvent("outbox-event-2", "employee.created", data);

    expect(outboxQueue.add).toHaveBeenCalledWith("employee.created", data, {
      attempts: 3,
      backoff: { type: "exponential", delay: 5_000 },
      removeOnComplete: { age: 86_400, count: 5_000 },
      removeOnFail: { age: 604_800, count: 5_000 },
      jobId: "outbox-event-2",
    });
  });

  it("skips active duplicate jobs and replaces failed or unknown ones", async () => {
    const { service, emailQueue } = makeService();
    const data = {
      kind: "direct" as const,
      outboxEventId: "event-1",
      tenantId: "tenant-1",
      message: { to: "alex@example.com", subject: "Welcome", text: "Hello" },
    };

    emailQueue.getJob.mockResolvedValueOnce(fakeJob("waiting"));
    await service.enqueueEmail("job-1", "direct", data);
    expect(emailQueue.add).not.toHaveBeenCalled();

    for (const state of ["failed", "unknown"]) {
      const existing = fakeJob(state);
      emailQueue.getJob.mockResolvedValueOnce(existing);
      await service.enqueueEmail(`job-${state}`, "direct", data);
      expect(existing.remove).toHaveBeenCalled();
      expect(emailQueue.add).toHaveBeenLastCalledWith("direct", data, expect.objectContaining({ jobId: `job-${state}` }));
    }
  });

  it("reports Redis health, reconnects lazy clients, and resets failed clients", async () => {
    const { service } = makeService();
    const internals = service as unknown as { createHealthClient(): FakeRedis; healthClient: FakeRedis | null };

    const readyClient = fakeRedis("ready");
    internals.createHealthClient = jest.fn().mockReturnValue(readyClient);
    await expect(service.isRedisAvailable()).resolves.toBe(true);
    expect(readyClient.ping).toHaveBeenCalled();
    readyClient.status = "end";

    const waitingClient = fakeRedis("wait");
    waitingClient.connect.mockImplementation(async () => {
      waitingClient.status = "ready";
    });
    internals.createHealthClient = jest.fn().mockReturnValue(waitingClient);
    await expect(service.isRedisAvailable()).resolves.toBe(true);
    expect(waitingClient.connect).toHaveBeenCalled();
    waitingClient.status = "end";

    const brokenClient = fakeRedis("ready", new Error("connection lost"));
    internals.createHealthClient = jest.fn().mockReturnValue(brokenClient);
    await expect(service.isRedisAvailable()).resolves.toBe(false);
    expect(brokenClient.disconnect).toHaveBeenCalled();
    expect(internals.healthClient).toBeNull();

    const unavailableClient = fakeRedis("connecting");
    internals.createHealthClient = jest.fn().mockReturnValue(unavailableClient);
    await expect(service.isRedisAvailable()).resolves.toBe(false);
    expect(unavailableClient.disconnect).toHaveBeenCalled();

    const endedClient = fakeRedis("end");
    const replacement = fakeRedis("ready");
    internals.healthClient = endedClient;
    internals.createHealthClient = jest.fn().mockReturnValue(replacement);
    await expect(service.isRedisAvailable()).resolves.toBe(true);
    expect(endedClient.disconnect).toHaveBeenCalled();
    expect(internals.healthClient).toBe(replacement);
  });

  it("closes queues and disconnects the health client on shutdown", async () => {
    const { service, emailQueue, outboxQueue } = makeService();
    const internals = service as unknown as { healthClient: FakeRedis | null };
    const client = fakeRedis("ready");
    internals.healthClient = client;

    await service.onApplicationShutdown();

    expect(client.disconnect).toHaveBeenCalled();
    expect(emailQueue.close).toHaveBeenCalled();
    expect(outboxQueue.close).toHaveBeenCalled();
    expect(internals.healthClient).toBeNull();
  });
});
