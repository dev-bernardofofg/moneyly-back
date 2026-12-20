import type { CardBillPayment } from '@infra/db/schema.types';
import type { DbExecutor } from '@modules/financial-period/financial-period.types';

export type CardBillPaymentKey = { userId: string; accountId: string; dueDate: Date };

export interface ICardBillPaymentRepository {
  findByAccountIds(userId: string, accountIds: string[]): Promise<CardBillPayment[]>;
  markManual(key: CardBillPaymentKey): Promise<CardBillPayment>;
  markImported(key: CardBillPaymentKey): Promise<boolean>;
  remove(key: CardBillPaymentKey): Promise<boolean>;
  replace(
    removed: CardBillPaymentKey[],
    added: CardBillPayment[],
    executor?: DbExecutor
  ): Promise<void>;
}
