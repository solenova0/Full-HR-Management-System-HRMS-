import type { ConfigService } from "@nestjs/config";
import { EmailProcessorService } from "./email-processor.service";

function makeHarness(options: { appUrl?: string; recipient?: unknown; mailError?: Error } = {}) {
  const config = {
    get: jest.fn((key: string) => (key === "APP_URL" ? options.appUrl : undefined)),
  } as unknown as ConfigService;
  const mail = {
    send: jest.fn().mockImplementation(async () => {
      if (options.mailError) throw options.mailError;
    }),
  };
  const tx = {
    user: {
      findUnique: jest.fn().mockResolvedValue(
        options.recipient === undefined ? { email: "alex@example.com", status: "ACTIVE" } : options.recipient,
      ),
    },
  };
  const tenantPrisma = { run: jest.fn((_tenantId: string, callback: (client: typeof tx) => unknown) => callback(tx)) };
  const service = new EmailProcessorService(config as never, mail as never, tenantPrisma as never);
  return { service, config, mail, tx, tenantPrisma };
}

function processJob(service: EmailProcessorService, data: unknown) {
  return (service as unknown as { process(job: { data: unknown }): Promise<unknown> }).process({ data });
}

describe("EmailProcessorService", () => {
  it("sends direct emails from job data", async () => {
    const { service, mail, tx } = makeHarness();
    const result = await processJob(service, {
      kind: "direct",
      outboxEventId: "event-1",
      tenantId: "tenant-1",
      message: { to: "alex@example.com", subject: "Welcome", text: "Hello", html: "<p>Hello</p>" },
    });

    expect(mail.send).toHaveBeenCalledWith({
      to: "alex@example.com",
      subject: "Welcome",
      text: "Hello",
      html: "<p>Hello</p>",
    });
    expect(tx.user.findUnique).not.toHaveBeenCalled();
    expect(result).toEqual({ sent: true, to: "alex@example.com" });
  });

  it("resolves active notification recipients and builds absolute links", async () => {
    const { service, mail, tx, tenantPrisma } = makeHarness({ appUrl: "https://hrms.example.com/" });
    const result = await processJob(service, {
      kind: "notification",
      outboxEventId: "event-2",
      tenantId: "tenant-1",
      notificationId: "notification-1",
      userId: "user-1",
      category: "leave",
      title: "Leave approved",
      body: "Your leave was approved",
      link: "/leave/requests/1",
    });

    expect(tenantPrisma.run).toHaveBeenCalledWith("tenant-1", expect.any(Function));
    expect(tx.user.findUnique).toHaveBeenCalledWith({
      where: { id: "user-1" },
      select: { email: true, status: true },
    });
    expect(mail.send).toHaveBeenCalledWith({
      to: "alex@example.com",
      subject: "Leave approved",
      text: "Your leave was approved\n\nView in HRMS: https://hrms.example.com/leave/requests/1",
    });
    expect(result).toEqual({ sent: true, to: "alex@example.com" });
  });

  it("normalizes relative links without leading slashes and preserves absolute links", async () => {
    const { service, mail } = makeHarness({ appUrl: "http://localhost:3000" });
    await processJob(service, {
      kind: "notification",
      outboxEventId: "event-3",
      tenantId: "tenant-1",
      notificationId: null,
      userId: "user-1",
      category: "payroll",
      title: "Payslip ready",
      body: "View your payslip",
      link: "payroll/payslips/1",
    });
    expect(mail.send).toHaveBeenCalledWith(
      expect.objectContaining({ text: "View your payslip\n\nView in HRMS: http://localhost:3000/payroll/payslips/1" }),
    );

    mail.send.mockClear();
    await processJob(service, {
      kind: "notification",
      outboxEventId: "event-4",
      tenantId: "tenant-1",
      notificationId: null,
      userId: "user-1",
      category: "payroll",
      title: "Payslip ready",
      body: "View your payslip",
      link: "https://docs.example.com/payroll",
    });
    expect(mail.send).toHaveBeenCalledWith(
      expect.objectContaining({ text: "View your payslip\n\nView in HRMS: https://docs.example.com/payroll" }),
    );
  });

  it("sends body-only notifications when no link or app URL is configured", async () => {
    const { service, mail, config } = makeHarness();
    await processJob(service, {
      kind: "notification",
      outboxEventId: "event-5",
      tenantId: "tenant-1",
      notificationId: null,
      userId: "user-1",
      category: "general",
      title: "Announcement",
      body: "Office closed tomorrow",
      link: null,
    });
    expect(config.get).toHaveBeenCalledWith("APP_URL");
    expect(mail.send).toHaveBeenCalledWith({
      to: "alex@example.com",
      subject: "Announcement",
      text: "Office closed tomorrow",
    });
  });

  it("fails notification jobs for missing or inactive recipients", async () => {
    for (const recipient of [null, { email: "alex@example.com", status: "INVITED" }]) {
      const { service, mail } = makeHarness({ recipient });
      await expect(
        processJob(service, {
          kind: "notification",
          outboxEventId: "event-6",
          tenantId: "tenant-1",
          notificationId: null,
          userId: "user-1",
          category: "leave",
          title: "Leave",
          body: "Body",
          link: null,
        }),
      ).rejects.toThrow("Notification recipient user-1 not found or inactive");
      expect(mail.send).not.toHaveBeenCalled();
    }
  });

  it("rejects unsupported job data and tolerates shutdown without a worker", async () => {
    const { service } = makeHarness();
    await expect(processJob(service, { kind: "sms" })).rejects.toThrow("Unsupported email job data");
    await expect(service.onApplicationShutdown()).resolves.toBeUndefined();
  });
});
