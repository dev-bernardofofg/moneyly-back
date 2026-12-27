import { and, desc, eq, gt, gte, inArray, lt, lte, sum } from 'drizzle-orm';
import { db } from '@infra/db';
import { billPaymentOutflows } from '@infra/db/schema';
import type { IBillPaymentOutflowRepository } from './IBillPaymentOutflowRepository';

export const billPaymentOutflowRepository = {
  async createMany(rows, executor = db) {
    if (rows.length === 0) return;
    await executor
      .insert(billPaymentOutflows)
      .values(rows)
      .onConflictDoNothing({
        target: [billPaymentOutflows.userId, billPaymentOutflows.externalId],
      });
  },

  async findExternalIds(userId, externalIds) {
    if (externalIds.length === 0) return [];
    const rows = await db
      .select({ externalId: billPaymentOutflows.externalId })
      .from(billPaymentOutflows)
      .where(
        and(
          eq(billPaymentOutflows.userId, userId),
          inArray(billPaymentOutflows.externalId, externalIds)
        )
      );
    return rows.map((row) => row.externalId);
  },

  async findInRange(userId, start, end) {
    return db
      .select({
        accountId: billPaymentOutflows.accountId,
        amount: billPaymentOutflows.amount,
        date: billPaymentOutflows.date,
      })
      .from(billPaymentOutflows)
      .where(
        and(
          eq(billPaymentOutflows.userId, userId),
          gte(billPaymentOutflows.date, start),
          lt(billPaymentOutflows.date, end)
        )
      )
      .orderBy(desc(billPaymentOutflows.date));
  },

  async findReconcileCandidates(userId, accountId, { start, end }) {
    return db
      .select({
        id: billPaymentOutflows.id,
        amount: billPaymentOutflows.amount,
        date: billPaymentOutflows.date,
        externalId: billPaymentOutflows.externalId,
      })
      .from(billPaymentOutflows)
      .where(
        and(
          eq(billPaymentOutflows.userId, userId),
          eq(billPaymentOutflows.accountId, accountId),
          gte(billPaymentOutflows.date, start),
          lte(billPaymentOutflows.date, end)
        )
      );
  },

  async sumAfter(userId, accountId, cutoff) {
    const [row] = await db
      .select({ total: sum(billPaymentOutflows.amount) })
      .from(billPaymentOutflows)
      .where(
        and(
          eq(billPaymentOutflows.userId, userId),
          eq(billPaymentOutflows.accountId, accountId),
          gt(billPaymentOutflows.date, cutoff)
        )
      );
    if (row?.total == null) return 0;
    return Number(row.total);
  },
} satisfies IBillPaymentOutflowRepository;
