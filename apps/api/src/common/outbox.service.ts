import { Injectable } from "@nestjs/common";
import type { Prisma } from "@prisma/client";

export interface OutboxInput {
  tenantId?: string | null;
  aggregateType: string;
  aggregateId: string;
  eventType: string;
  payload: Record<string, unknown>;
}

@Injectable()
export class OutboxService {
  async emit(tx: Prisma.TransactionClient, input: OutboxInput): Promise<void> {
    await tx.outboxEvent.create({
      data: {
        tenantId: input.tenantId ?? null,
        aggregateType: input.aggregateType,
        aggregateId: input.aggregateId,
        eventType: input.eventType,
        payload: input.payload as Prisma.InputJsonValue,
      },
    });
  }
}
