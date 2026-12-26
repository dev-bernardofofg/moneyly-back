import { and, desc, eq, gte, lte, sql } from 'drizzle-orm';
import { db } from '@infra/db';
import { freeBalanceSnapshots } from '@infra/db/schema';
import type { FreeBalanceSnapshot } from '@infra/db/schema.types';
import type { IFreeBalanceSnapshotInput } from '../overview.types';
import type { IFreeBalanceSnapshotRepository } from './IFreeBalanceSnapshotRepository';

export const freeBalanceSnapshotRepository = {
  async upsert(input: IFreeBalanceSnapshotInput): Promise<void> {
    await db
      .insert(freeBalanceSnapshots)
      .values(input)
      .onConflictDoUpdate({
        target: [freeBalanceSnapshots.userId, freeBalanceSnapshots.day],
        set: { total: input.total, confidence: input.confidence, updatedAt: sql`now()` },
      });
  },

  async findLatestBetween(
    userId: string,
    from: Date,
    to: Date
  ): Promise<FreeBalanceSnapshot | undefined> {
    const [latest] = await db
      .select()
      .from(freeBalanceSnapshots)
      .where(
        and(
          eq(freeBalanceSnapshots.userId, userId),
          gte(freeBalanceSnapshots.day, from),
          lte(freeBalanceSnapshots.day, to)
        )
      )
      .orderBy(desc(freeBalanceSnapshots.day))
      .limit(1);
    return latest;
  },
} satisfies IFreeBalanceSnapshotRepository;
