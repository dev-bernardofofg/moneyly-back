import { eq } from 'drizzle-orm';
import { db } from '@infra/db';
import { cardOpenBills } from '@infra/db/schema';
import type { CardOpenBill } from '@infra/db/schema.types';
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

  async remove(key: CardOpenBillKey): Promise<boolean> {
    const rows = await db.delete(cardOpenBills).where(byKey(key)).returning();
    return rows.length > 0;
  },
} satisfies ICardOpenBillRepository;
