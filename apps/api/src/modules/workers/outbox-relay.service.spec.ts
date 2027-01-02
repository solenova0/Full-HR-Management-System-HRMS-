import { ConfigService } from "@nestjs/config";
import { OutboxStatus } from "@prisma/client";
import { OutboxRelayService } from "./outbox-relay.service";

const tenantId = "22222222-2222-4222-8222-222222222222";

interface ClaimedEventShape {
  id: string;
  tenantId: string;
  aggregateType: string;
  aggregateId: string;
  eventType: string;
  payload: unknown;
  previousAttempts: number;
  attempts: number;
}

function config(values: Record<string, string> = {}): ConfigService {
  return { get: jest.fn((key: string) => values[key]) } as unknown as ConfigService;
}

function makeHarness(options: { redis?: boolean; values?: Record<string, string> } = {}) {
  const tx = {
    outboxEvent: {
      findMany: jest.fn().mockResolvedValue([]),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
  };
  const prisma = { tenant: { findMany: jest.fn().mockResolvedValue([{ id: tenantId }]) } };
  const tenantPrisma = { run: jest.fn((_tenantId: string, callback: (client: typeof tx) => unknown) => callback(tx)) };
  const queues = {
    isRedisAvailable: jest.fn().mockResolvedValue(options.redis ?? true),
    enqueueEmail: jest.fn().mockResolvedValue(undefined),
    enqueueEvent: jest.fn().mockResolvedValue(undefined),
  };
  const service = new OutboxRelayService(config(options.values), prisma as never, tenantPrisma as never, queues as never);
  return { service, tx, prisma, tenantPrisma, queues };
}

function internals(service: OutboxRelayService) {
  return service as unknown as {
    tick(): Promise<void>;
    claimTenantEvents(tenantId: string): Promise<ClaimedEventShape[]>;
    publish(event: ClaimedEventShape): Promise<void>;
    processClaimedEvent(event: ClaimedEventShape): Promise<void>;
    recordFailure(event: ClaimedEventShape, error: unknown): Promise<void>;
  };
}

function event(overrides: Partial<ClaimedEventShape> = {}): ClaimedEventShape {
  return {
    id: "event-1",
    tenantId,
    aggregateType: "Employee",
    aggregateId: "employee-1",
    eventType: "employee.created",
    payload: { employeeId: "employee-1" },
    previousAttempts: 0,
    attempts: 1,
    ...overrides,
  };
}

describe("OutboxRelayService", () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it("validates positive integer configuration values", () => {
    expect(() => makeHarness({ values: { OUTBOX_BATCH_SIZE: "0" } })).toThrow("OUTBOX_BATCH_SIZE must be a positive integer");
    expect(() => makeHarness({ values: { OUTBOX_POLL_INTERVAL_MS: "1.5" } })).toThrow("OUTBOX_POLL_INTERVAL_MS must be a positive integer");
  });

  it("publishes direct email outbox events with validated payloads", async () => {
    const { service, queues } = makeHarness();
    await internals(service).publish(
      event({
        eventType: "EMAIL_SEND",
        payload: { to: "alex@example.com", subject: "Welcome", text: "Hello", html: "<p>Hello</p>" },
      }),
    );
    expect(queues.enqueueEmail).toHaveBeenCalledWith("outbox-event-1", "direct", {
      kind: "direct",
      outboxEventId: "event-1",
      tenantId,
      message: { to: "alex@example.com", subject: "Welcome", text: "Hello", html: "<p>Hello</p>" },
    });
  });

  it("publishes notification email requests and generic domain events", async () => {
    const { service, queues } = makeHarness();
    await internals(service).publish(
      event({
        eventType: "notification.email.requested",
        payload: {
          notificationId: "notification-1",
          userId: "user-1",
          category: "leave",
          title: "Leave approved",
          body: "Your leave was approved",
          link: "/leave",
        },
      }),
    );
    expect(queues.enqueueEmail).toHaveBeenCalledWith("outbox-event-1", "notification", {
      kind: "notification",
      outboxEventId: "event-1",
      tenantId,
      notificationId: "notification-1",
      userId: "user-1",
      category: "leave",
      title: "Leave approved",
      body: "Your leave was approved",
      link: "/leave",
    });

    await internals(service).publish(event());
    expect(queues.enqueueEvent).toHaveBeenCalledWith("outbox-event-1", "employee.created", {
      outboxEventId: "event-1",
      tenantId,
      aggregateType: "Employee",
      aggregateId: "employee-1",
      eventType: "employee.created",
      payload: { employeeId: "employee-1" },
    });
  });

  it("rejects malformed email payloads before enqueueing", async () => {
    const { service, queues } = makeHarness();
    const direct = (payload: unknown) => internals(service).publish(event({ eventType: "EMAIL_SEND", payload }));
    await expect(direct([])).rejects.toThrow("payload must be a JSON object");
    await expect(direct({ subject: "x", text: "x" })).rejects.toThrow("payload.to must be a non-empty string");
    await expect(direct({ to: "a@b", subject: "", text: "x" })).rejects.toThrow("payload.subject must be a non-empty string");
    await expect(direct({ to: "a@b", subject: "x", text: "x", html: 42 })).rejects.toThrow("payload.html must be a string when present");
    await expect(
      internals(service).publish(event({ eventType: "notification.email.requested", payload: { userId: "u", category: "c", title: "t", body: "b", link: 1 } })),
    ).rejects.toThrow("payload.link must be a string when present");
    expect(queues.enqueueEmail).not.toHaveBeenCalled();
  });

  it("marks successfully published events as processed", async () => {
    const { service, tx } = makeHarness();
    const publish = jest.spyOn(internals(service), "publish").mockResolvedValue();
    await internals(service).processClaimedEvent(event());
    expect(publish).toHaveBeenCalled();
    expect(tx.outboxEvent.updateMany).toHaveBeenCalledWith({
      where: { id: "event-1", tenantId, status: OutboxStatus.PROCESSING, attempts: 1 },
      data: { status: OutboxStatus.PROCESSED, processedAt: expect.any(Date), lastError: null },
    });
  });

  it("retries failed publications with exponential backoff", async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date("2027-01-02T12:00:00.000Z"));
    const { service, tx, queues } = makeHarness();
    const publish = jest.spyOn(internals(service), "publish").mockRejectedValue(new Error("queue down"));

    await internals(service).processClaimedEvent(event({ attempts: 2 }));

    expect(publish).toHaveBeenCalled();
    expect(queues.isRedisAvailable).toHaveBeenCalled();
    expect(tx.outboxEvent.updateMany).toHaveBeenCalledWith({
      where: { id: "event-1", tenantId, status: OutboxStatus.PROCESSING, attempts: 2 },
      data: {
        status: OutboxStatus.PENDING,
        availableAt: new Date("2027-01-02T12:00:10.000Z"),
        lastError: "queue down",
      },
    });
  });

  it("marks exhausted events as permanently failed", async () => {
    const { service, tx } = makeHarness();
    jest.spyOn(internals(service), "publish").mockRejectedValue(new Error("still down"));

    await internals(service).processClaimedEvent(event({ attempts: 5 }));

    expect(tx.outboxEvent.updateMany).toHaveBeenCalledWith({
      where: { id: "event-1", tenantId, status: OutboxStatus.PROCESSING, attempts: 5 },
      data: { status: OutboxStatus.FAILED, lastError: "still down" },
    });
  });

  it("rolls back failed events when Redis is unavailable", async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date("2027-01-02T12:00:00.000Z"));
    const { service, tx } = makeHarness();
    const publish = jest.spyOn(internals(service), "publish").mockRejectedValue(new Error("queue down"));
    const { queues } = makeHarness({ redis: true });
    (service as unknown as { queues: typeof queues }).queues.isRedisAvailable.mockResolvedValue(false);

    await internals(service).processClaimedEvent(event({ attempts: 3, previousAttempts: 2 }));

    expect(publish).toHaveBeenCalled();
    expect(tx.outboxEvent.updateMany).toHaveBeenCalledWith({
      where: { id: "event-1", tenantId, status: OutboxStatus.PROCESSING, attempts: 3 },
      data: {
        status: OutboxStatus.PENDING,
        attempts: 2,
        availableAt: new Date("2027-01-02T12:00:05.000Z"),
        lastError: "queue down",
      },
    });
  });

  it("claims eligible events and expires exhausted ones", async () => {
    const { service, tx } = makeHarness();
    tx.outboxEvent.findMany.mockResolvedValue([
      {
        id: "event-exhausted",
        tenantId,
        aggregateType: "Employee",
        aggregateId: "a",
        eventType: "employee.created",
        payload: {},
        status: OutboxStatus.PENDING,
        attempts: 5,
        availableAt: new Date("2027-01-02T11:00:00.000Z"),
        createdAt: new Date("2027-01-02T10:00:00.000Z"),
      },
      {
        id: "event-ready",
        tenantId,
        aggregateType: "Employee",
        aggregateId: "b",
        eventType: "employee.created",
        payload: { b: true },
        status: OutboxStatus.PENDING,
        attempts: 0,
        availableAt: new Date("2027-01-02T11:00:00.000Z"),
        createdAt: new Date("2027-01-02T10:00:00.000Z"),
      },
    ]);
    tx.outboxEvent.updateMany
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 1 });

    const claimed = await internals(service).claimTenantEvents(tenantId);

    expect(tx.outboxEvent.updateMany).toHaveBeenNthCalledWith(1, {
      where: { id: "event-exhausted", tenantId, status: OutboxStatus.PENDING, attempts: 5 },
      data: { status: OutboxStatus.FAILED, lastError: "Maximum outbox delivery attempts exceeded" },
    });
    expect(tx.outboxEvent.updateMany).toHaveBeenNthCalledWith(2, {
      where: {
        id: "event-ready",
        tenantId,
        status: OutboxStatus.PENDING,
        attempts: 0,
        availableAt: { lte: expect.any(Date) },
      },
      data: {
        status: OutboxStatus.PROCESSING,
        attempts: { increment: 1 },
        availableAt: expect.any(Date),
      },
    });
    expect(claimed).toEqual([
      {
        id: "event-ready",
        tenantId,
        aggregateType: "Employee",
        aggregateId: "b",
        eventType: "employee.created",
        payload: { b: true },
        previousAttempts: 0,
        attempts: 1,
      },
    ]);
  });

  it("skips polling while Redis is unavailable and processes claimed events when available", async () => {
    const unavailable = makeHarness({ redis: false });
    await internals(unavailable.service).tick();
    expect(unavailable.prisma.tenant.findMany).not.toHaveBeenCalled();

    const available = makeHarness({ redis: true });
    const claim = jest.spyOn(internals(available.service), "claimTenantEvents").mockResolvedValue([event()]);
    const process = jest.spyOn(internals(available.service), "processClaimedEvent").mockResolvedValue();
    await internals(available.service).tick();
    expect(available.prisma.tenant.findMany).toHaveBeenCalledWith({
      where: { deletedAt: null },
      select: { id: true },
      orderBy: { createdAt: "asc" },
    });
    expect(claim).toHaveBeenCalledWith(tenantId);
    expect(process).toHaveBeenCalledWith(expect.objectContaining({ id: "event-1" }));
  });
});
