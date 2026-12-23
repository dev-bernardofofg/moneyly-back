import { eq } from 'drizzle-orm';
import { db } from '@infra/db';
import { cardOpenBills } from '@infra/db/schema';
import type { CardOpenBill } from '@infra/db/schema.types';
import type { DbExecutor } from '@modules/financial-period/financial-period.types';
import { byKey } from '../helpers/card-open-bill-key';
import type {
  CardOpenBillKey,
  CardOpenBillValue,
  ICardOpenBillRepository,
} from './ICardOpenBillRepository';

export const cardOpenBillRepository = {
  async findByUserId(userId: string): Promise<CardOpenBill[]> {
    return db.select().from(cardOpenBills).where(eq(cardOpenBills.userId, userId));
  },

  async upsert(value: CardOpenBillValue): Promise<CardOpenBill> {
    const [row] = await db
      .insert(cardOpenBills)
      .values(value)
      .onConflictDoUpdate({
        target: [cardOpenBills.accountId, cardOpenBills.dueDate],
        set: { amount: value.amount, informedAt: value.informedAt },
      })
      .returning();
    return row!;
  },

  async remove(key: CardOpenBillKey, executor: DbExecutor = db): Promise<boolean> {
    const rows = await executor.delete(cardOpenBills).where(byKey(key)).returning();
    return rows.length > 0;
  },

  // Tudo ou nada: apaga antes de gravar porque a data nova de uma linha pode ser a antiga de outra.
  async replace(
    removed: CardOpenBillKey[],
    added: CardOpenBillValue[],
    executor: DbExecutor = db
  ): Promise<void> {
    await executor.transaction(async (tx) => {
      for (const key of removed) await tx.delete(cardOpenBills).where(byKey(key));
      for (const value of added) {
        await tx
          .insert(cardOpenBills)
          .values(value)
          .onConflictDoUpdate({
            target: [cardOpenBills.accountId, cardOpenBills.dueDate],
            set: { amount: value.amount, informedAt: value.informedAt },
          });
      }
    });
  },
} satisfies ICardOpenBillRepository;
