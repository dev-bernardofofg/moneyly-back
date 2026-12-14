import { and, eq } from 'drizzle-orm';
import { cardOpenBills } from '@infra/db/schema';
import type { CardOpenBillKey } from '../repositories/ICardOpenBillRepository';

export const byKey = ({ userId, accountId, dueDate }: CardOpenBillKey) =>
  and(
    eq(cardOpenBills.userId, userId),
    eq(cardOpenBills.accountId, accountId),
    eq(cardOpenBills.dueDate, dueDate)
  );
