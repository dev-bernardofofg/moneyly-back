import { and, eq } from 'drizzle-orm';
import { cardBillPayments } from '@infra/db/schema';
import type { CardBillPaymentKey } from '../repositories/ICardBillPaymentRepository';

export const byKey = ({ userId, accountId, dueDate }: CardBillPaymentKey) =>
  and(
    eq(cardBillPayments.userId, userId),
    eq(cardBillPayments.accountId, accountId),
    eq(cardBillPayments.dueDate, dueDate)
  );
