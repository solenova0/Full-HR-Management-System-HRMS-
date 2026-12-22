import { Injectable } from "@nestjs/common";
import { Prisma, type AuditLog } from "@prisma/client";
import type { AuthUser } from "../../common/decorators";
import type { AuditListQueryDto } from "../../common/dto";
import { badRequest, notFound } from "../../common/errors";
import { pageArgs, paginated } from "../../common/pagination";
import { TenantPrismaService } from "../../common/prisma/tenant-prisma.service";
import { addDays, canonicalize, parseDateOnly, sha256Hex } from "../../common/utils";

interface ActorSummary {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
}

@Injectable()
export class AuditServiceQuery {
  constructor(private readonly tenantPrisma: TenantPrismaService) {}

  private async actorMap(tx: Prisma.TransactionClient, rows: AuditLog[]): Promise<Map<string, ActorSummary>> {
    const ids = [...new Set(rows.map((row) => row.actorUserId).filter((id): id is string => Boolean(id)))];
    if (ids.length === 0) return new Map();
    const users = await tx.user.findMany({
      where: { id: { in: ids } },
      select: { id: true, email: true, firstName: true, lastName: true },
    });
    return new Map(users.map((user) => [user.id, user]));
  }

  private present(row: AuditLog, actors: Map<string, ActorSummary>) {
    return { ...row, actorUser: row.actorUserId ? actors.get(row.actorUserId) ?? null : null };
  }

  async list(user: AuthUser, query: AuditListQueryDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const { skip, take, page, pageSize } = pageArgs(query);
      const where: Prisma.AuditLogWhereInput = { tenantId: user.tenantId };
      if (query.action) where.action = { contains: query.action, mode: "insensitive" };
      if (query.entityType) where.entityType = { contains: query.entityType, mode: "insensitive" };
      if (query.entityId) where.entityId = query.entityId;
      if (query.actorUserId) where.actorUserId = query.actorUserId;
      if (query.from || query.to) {
        const from = query.from ? parseDateOnly(query.from) : null;
        const to = query.to ? parseDateOnly(query.to) : null;
        if (from && to && from.getTime() > to.getTime()) {
          throw badRequest("INVALID_DATE_RANGE", "from cannot be after to");
        }
        where.createdAt = {
          ...(from ? { gte: from } : {}),
          ...(to ? { lt: addDays(to, 1) } : {}),
        };
      }
      if (query.search) {
        where.OR = [
          { action: { contains: query.search, mode: "insensitive" } },
          { entityType: { contains: query.search, mode: "insensitive" } },
        ];
      }
      const [rows, total] = await Promise.all([
        tx.auditLog.findMany({
          where,
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          skip,
          take,
        }),
        tx.auditLog.count({ where }),
      ]);
      const actors = await this.actorMap(tx, rows);
      return paginated(rows.map((row) => this.present(row, actors)), total, page, pageSize);
    });
  }

  async getOne(user: AuthUser, id: string) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const row = await tx.auditLog.findUnique({ where: { id } });
      if (!row || row.tenantId !== user.tenantId) {
        throw notFound("AUDIT_LOG_NOT_FOUND", "Audit log entry not found");
      }
      const actors = await this.actorMap(tx, [row]);
      return this.present(row, actors);
    });
  }

  async verify(user: AuthUser) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const rows = await tx.auditLog.findMany({
        where: { tenantId: user.tenantId },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      });
      let previousHash: string | null = null;
      let checked = 0;
      for (const row of rows) {
        if (row.previousHash !== previousHash) {
          return { valid: false, checked, total: rows.length, brokenAt: row.id, reason: "PREVIOUS_HASH_MISMATCH" };
        }
        const recomputed = sha256Hex(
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
        if (recomputed !== row.hash) {
          return { valid: false, checked, total: rows.length, brokenAt: row.id, reason: "HASH_MISMATCH" };
        }
        previousHash = row.hash;
        checked += 1;
      }
      return { valid: true, checked, total: rows.length, brokenAt: null, reason: null };
    });
  }
}
