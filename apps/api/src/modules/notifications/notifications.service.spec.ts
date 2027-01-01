import type { AuthUser } from "../../common/decorators";
import { NotificationsService } from "./notifications.service";

const user: AuthUser = {
  userId: "11111111-1111-4111-8111-111111111111",
  tenantId: "22222222-2222-4222-8222-222222222222",
  membershipId: "33333333-3333-4333-8333-333333333333",
  sessionId: "44444444-4444-4444-8444-444444444444",
  email: "employee@example.com",
  firstName: "Ada",
  lastName: "Lovelace",
  roles: [],
  permissions: ["notification:read"],
  dataScope: "SELF",
  employeeId: null,
};

function makeHarness() {
  const tx = {
    notificationPreference: {
      findUnique: jest.fn().mockResolvedValue(null),
    },
    notification: {
      create: jest.fn().mockResolvedValue({ id: "notif-1" }),
      findUnique: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
      update: jest.fn().mockImplementation(async ({ data }) => ({ id: "notif-1", ...data })),
      updateMany: jest.fn().mockResolvedValue({ count: 2 }),
    },
    membership: {
      findMany: jest.fn().mockResolvedValue([{ userId: user.userId }]),
    },
  };
  const tenantPrisma = {
    run: jest.fn((_tenantId: string, callback: (client: typeof tx) => unknown) => callback(tx)),
  };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const outbox = { emit: jest.fn().mockResolvedValue(undefined) };
  const service = new NotificationsService(tenantPrisma as never, audit as never, outbox as never);
  return { service, tx, tenantPrisma, audit, outbox };
}

describe("NotificationsService", () => {
  it("delivers in-app and email notifications using default preferences", async () => {
    const { service, tx, outbox } = makeHarness();
    const result = await service.deliver(tx as never, {
      tenantId: user.tenantId,
      userId: user.userId,
      category: "LEAVE",
      title: "Leave approved",
      body: "Your request was approved",
      link: "/leave",
    });
    expect(result).toEqual({ notificationId: "notif-1", inAppCreated: true, emailQueued: true });
    expect(tx.notification.create).toHaveBeenCalledWith({
      data: {
        tenantId: user.tenantId,
        userId: user.userId,
        type: "LEAVE",
        title: "Leave approved",
        body: "Your request was approved",
        link: "/leave",
      },
    });
    expect(outbox.emit).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ eventType: "notification.email.requested" }),
    );
  });

  it("honors preferences that disable in-app delivery and email separately", async () => {
    const { service, tx, outbox } = makeHarness();
    tx.notificationPreference.findUnique.mockResolvedValue({ inAppEnabled: false, emailEnabled: true });
    const emailOnly = await service.deliver(tx as never, {
      tenantId: user.tenantId,
      userId: user.userId,
      category: "PAYROLL",
      title: "Payslip ready",
      body: "View your payslip",
    });
    expect(emailOnly).toEqual({ notificationId: null, inAppCreated: false, emailQueued: true });
    expect(tx.notification.create).not.toHaveBeenCalled();
    expect(outbox.emit).toHaveBeenCalledTimes(1);

    tx.notificationPreference.findUnique.mockResolvedValue({ inAppEnabled: true, emailEnabled: false });
    const inAppOnly = await service.deliver(tx as never, {
      tenantId: user.tenantId,
      userId: user.userId,
      category: "PAYROLL",
      title: "Payslip ready",
      body: "View your payslip",
    });
    expect(inAppOnly).toEqual({ notificationId: "notif-1", inAppCreated: true, emailQueued: false });
    expect(outbox.emit).toHaveBeenCalledTimes(1);
  });

  it("marks notifications read only for the owning user and is idempotent", async () => {
    const { service, tx } = makeHarness();
    tx.notification.findUnique.mockResolvedValue({
      id: "notif-1",
      tenantId: user.tenantId,
      userId: "other-user",
      readAt: null,
    });
    await expect(service.markRead(user, "notif-1")).rejects.toMatchObject({ status: 404 });
    expect(tx.notification.update).not.toHaveBeenCalled();

    const readAt = new Date("2027-01-01T10:00:00.000Z");
    tx.notification.findUnique.mockResolvedValue({
      id: "notif-1",
      tenantId: user.tenantId,
      userId: user.userId,
      readAt,
    });
    await expect(service.markRead(user, "notif-1")).resolves.toMatchObject({ readAt });
    expect(tx.notification.update).not.toHaveBeenCalled();
  });

  it("marks only the current user's unread notifications as read", async () => {
    const { service, tx } = makeHarness();
    await expect(service.markAllRead(user)).resolves.toEqual({ updated: 2 });
    expect(tx.notification.updateMany).toHaveBeenCalledWith({
      where: { tenantId: user.tenantId, userId: user.userId, readAt: null },
      data: { readAt: expect.any(Date) },
    });
  });

  it("rejects notifications addressed to non-members", async () => {
    const { service, tx, audit } = makeHarness();
    await expect(
      service.send(user, {
        userIds: [user.userId, "55555555-5555-4555-8555-555555555555"],
        category: "SYSTEM",
        title: "Maintenance",
        body: "Scheduled maintenance tonight",
      }),
    ).rejects.toMatchObject({ status: 400 });
    expect(tx.notification.create).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  });

  it("sends to active members and records delivery counts", async () => {
    const { service, tx, audit } = makeHarness();
    const result = await service.send(user, {
      category: "SYSTEM",
      title: "Maintenance",
      body: "Scheduled maintenance tonight",
    });
    expect(result).toEqual({ recipients: 1, inAppCreated: 1, emailQueued: 1 });
    expect(tx.notification.create).toHaveBeenCalledTimes(1);
    expect(audit.record).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        action: "notification.sent",
        after: { recipients: 1, inAppCreated: 1, emailQueued: 1 },
      }),
    );
  });
});
