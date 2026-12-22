import { Injectable } from "@nestjs/common";
import type { Prisma } from "@prisma/client";

@Injectable()
export class NumberSequenceService {
  async next(
    tx: Prisma.TransactionClient,
    tenantId: string,
    key: string,
    prefix = "",
    padding = 4,
  ): Promise<string> {
    const sequence = await tx.numberSequence.upsert({
      where: { tenantId_key: { tenantId, key } },
      update: { nextValue: { increment: 1 } },
      create: { tenantId, key, prefix, padding, nextValue: 2 },
    });
    const value = sequence.nextValue - 1;
    return `${prefix}${String(value).padStart(padding, "0")}`;
  }
}
