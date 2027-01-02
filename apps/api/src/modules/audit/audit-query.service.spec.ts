import type { AuditLog } from "@prisma/client";
import type { AuthUser } from "../../common/decorators";
import { canonicalize, sha256Hex } from "../../common/utils";
import { AuditServiceQuery } from "./audit-query.service";

const user: AuthUser = {
  userId: "11111111-1111-4111-8111-111111111111",
  tenantId: "22222222-2222-4222-8222-222222222222",
  membershipId: "33333333-3333-4333-8333-333333333333",
  sessionId: "44444444-4444-4444-8444-444444444444",
  email: "auditor@example.com",
  firstName: "Audit",
  lastName: "Viewer",
  roles: [],
  permissions: ["audit:read"],
  dataScope: "TENANT",
  employeeId: null,
};

function hashFor(row: Omit<AuditLog, "hash">): string {
  return sha256Hex(
    canonicalize({
      tenantId: row.tenantId,
      actorUserId: row.actorUserId,
      actorMembershipId: row.actorMembershipId,
      action: row.action,
      entityType: row.entityType,
      entityId: row.entityId ?? null,
      requestId: row.requestId,
      ipAddress: row.ipAddress,
      userAgent: row.userAgent,
      before: row.before,
      after: row.after,
      metadata: row.metadata,
      previousHash: row.previousHash,
      createdAt: row.createdAt.toISOString(),
    }),
  );
}

function makeRow(overrides: Partial<AuditLog> = {}, previousHash: string | null = null, createdAt = new Date("2027-01-02T09:00:00.000Z")): AuditLog {
  const base = {
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    tenantId: user.tenantId,
    actorUserId: user.userId,
    actorMembershipId: user.membershipId,
    action: "employee.updated",
    entityType: "Employee",
    entityId: "emp-1",
    requestId: "req-1",
    ipAddress: "127.0.0.1",
    userAgent: "jest",
    before: { status: "ACTIVE" },
    after: { status: "TERMINATED" },
    metadata: null,
    previousHash,
    createdAt,
    ...overrides,
  };
  return { ...base, hash: hashFor(base) };
}

function makeHarness(rows: AuditLog[] = []) {
  const tx = {
    auditLog: {
      findMany: jest.fn().mockResolvedValue(rows),
      count: jest.fn().mockResolvedValue(rows.length),
      findUnique: jest.fn().mockResolvedValue(rows[0] ?? null),
    },
    user: {
      findMany: jest.fn().mockResolvedValue([
        { id: user.userId, email: user.email, firstName: user.firstName, lastName: user.lastName },
      ]),
    },
  };
  const tenantPrisma = { run: jest.fn((_tenantId: string, callback: (client: typeof tx) => unknown) => callback(tx)) };
  const service = new AuditServiceQuery(tenantPrisma as never);
  return { service, tx };
}

describe("AuditServiceQuery", () => {
  it("filters audit logs and enriches actor summaries", async () => {
    const row = makeRow();
    const { service, tx } = makeHarness([row]);

    const result = await service.list(user, {
      action: "updated",
      entityType: "employee",
      entityId: "emp-1",
      actorUserId: user.userId,
      from: "2027-01-01",
      to: "2027-01-02",
      search: "status",
      page: 2,
      pageSize: 10,
      sortOrder: "desc",
    });

    expect(tx.auditLog.findMany).toHaveBeenCalledWith({
      where: {
        tenantId: user.tenantId,
        action: { contains: "updated", mode: "insensitive" },
        entityType: { contains: "employee", mode: "insensitive" },
        entityId: "emp-1",
        actorUserId: user.userId,
        createdAt: {
          gte: new Date("2027-01-01T00:00:00.000Z"),
          lt: new Date("2027-01-03T00:00:00.000Z"),
        },
        OR: [
          { action: { contains: "status", mode: "insensitive" } },
          { entityType: { contains: "status", mode: "insensitive" } },
        ],
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: 10,
      take: 10,
    });
    expect(result.data[0]?.actorUser).toEqual({
      id: user.userId,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
    });
    expect(result.meta).toMatchObject({ total: 1, page: 2, pageSize: 10, totalPages: 1 });
  });

  it("rejects inverted date ranges before querying", async () => {
    const { service, tx } = makeHarness();
    await expect(service.list(user, { from: "2027-01-03", to: "2027-01-02", page: 1, pageSize: 20, sortOrder: "desc" })).rejects.toMatchObject({
      status: 400,
      response: { code: "INVALID_DATE_RANGE" },
    });
    expect(tx.auditLog.findMany).not.toHaveBeenCalled();
  });

  it("handles entries without actors", async () => {
    const row = makeRow({ actorUserId: null });
    const { service, tx } = makeHarness([row]);
    const result = await service.list(user, { page: 1, pageSize: 20, sortOrder: "desc" });
    expect(tx.user.findMany).not.toHaveBeenCalled();
    expect(result.data[0]?.actorUser).toBeNull();
  });

  it("returns one audit entry only when it belongs to the tenant", async () => {
    const row = makeRow();
    const { service, tx } = makeHarness([row]);
    await expect(service.getOne(user, row.id)).resolves.toMatchObject({ id: row.id, actorUser: { id: user.userId } });

    tx.auditLog.findUnique.mockResolvedValueOnce({ ...row, tenantId: "other-tenant" });
    await expect(service.getOne(user, row.id)).rejects.toMatchObject({ status: 404 });
  });

  it("verifies a valid hash chain", async () => {
    const first = makeRow({ id: "row-1", action: "first" }, null, new Date("2027-01-02T09:00:00.000Z"));
    const second = makeRow({ id: "row-2", action: "second" }, first.hash, new Date("2027-01-02T09:01:00.000Z"));
    const { service } = makeHarness([first, second]);

    await expect(service.verify(user)).resolves.toEqual({
      valid: true,
      checked: 2,
      total: 2,
      brokenAt: null,
      reason: null,
    });
  });

  it("reports previous-hash mismatches and tampered content", async () => {
    const first = makeRow({ id: "row-1" }, null);
    const brokenLink = makeRow({ id: "row-2" }, "wrong-hash", new Date("2027-01-02T09:01:00.000Z"));
    const { service } = makeHarness([first, brokenLink]);
    await expect(service.verify(user)).resolves.toEqual({
      valid: false,
      checked: 1,
      total: 2,
      brokenAt: "row-2",
      reason: "PREVIOUS_HASH_MISMATCH",
    });

    const tampered = { ...makeRow({ id: "row-3" }), action: "tampered" };
    const { service: tamperedService } = makeHarness([tampered]);
    await expect(tamperedService.verify(user)).resolves.toEqual({
      valid: false,
      checked: 0,
      total: 1,
      brokenAt: "row-3",
      reason: "HASH_MISMATCH",
    });
  });
});
