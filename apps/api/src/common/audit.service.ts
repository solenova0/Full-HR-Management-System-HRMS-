import { Injectable } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { currentRequest, getRequestContext } from "./context/request-context";
import type { AuthUser } from "./decorators";
import { canonicalize, redactSensitive, sha256Hex } from "./utils";

export interface AuditRecordInput {
  tenantId: string;
  action: string;
  entityType: string;
  entityId?: string | null;
  actorUserId?: string | null;
  actorMembershipId?: string | null;
  before?: unknown;
  after?: unknown;
  metadata?: Record<string, unknown>;
}

@Injectable()
export class AuditService {
  async record(tx: Prisma.TransactionClient, input: AuditRecordInput): Promise<void> {
    const req = currentRequest();
    const user = (req as (typeof req & { user?: AuthUser }) | undefined)?.user;
    const requestId = getRequestContext()?.requestId ?? null;
    const forwarded = req?.headers["x-forwarded-for"];
    const ipAddress =
      (typeof forwarded === "string" ? forwarded.split(",")[0]?.trim() : undefined) ?? req?.ip ?? null;
    const userAgent = req?.headers["user-agent"]?.slice(0, 500) ?? null;
    const actorUserId = input.actorUserId ?? user?.userId ?? null;
    const actorMembershipId = input.actorMembershipId ?? user?.membershipId ?? null;

    await tx.$queryRaw`SELECT 1::int AS locked FROM (SELECT pg_advisory_xact_lock(hashtextextended(${input.tenantId}, 0))) AS lock_call`;
    const previous = await tx.auditLog.findFirst({
      where: { tenantId: input.tenantId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: { hash: true, createdAt: true },
    });
    const previousHash = previous?.hash ?? null;
    const now = new Date();
    const createdAt = previous && now.getTime() <= previous.createdAt.getTime()
      ? new Date(previous.createdAt.getTime() + 1)
      : now;
    const before = input.before === undefined ? null : redactSensitive(input.before);
    const after = input.after === undefined ? null : redactSensitive(input.after);
    const metadata = input.metadata ? redactSensitive(input.metadata) : null;
    const hash = sha256Hex(
      canonicalize({
        tenantId: input.tenantId,
        actorUserId,
        actorMembershipId,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId ?? null,
        requestId,
        ipAddress,
        userAgent,
        before,
        after,
        metadata,
        previousHash,
        createdAt: createdAt.toISOString(),
      }),
    );
    await tx.auditLog.create({
      data: {
        tenantId: input.tenantId,
        actorUserId,
        actorMembershipId,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId ?? null,
        requestId,
        ipAddress,
        userAgent,
        before: before === null ? undefined : (before as object),
        after: after === null ? undefined : (after as object),
        metadata: metadata === null ? undefined : (metadata as object),
        previousHash,
        hash,
        createdAt,
      },
    });
  }
}
