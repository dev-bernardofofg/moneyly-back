import type { CardOpenBill } from '@infra/db/schema.types';
import type { DbExecutor } from '@modules/financial-period/financial-period.types';

export type CardOpenBillKey = { userId: string; accountId: string; dueDate: Date };

export type CardOpenBillValue = CardOpenBillKey & { amount: number; informedAt: Date };

export interface ICardOpenBillRepository {
  findByUserId(userId: string): Promise<CardOpenBill[]>;
  upsert(value: CardOpenBillValue): Promise<CardOpenBill>;
  remove(key: CardOpenBillKey, executor?: DbExecutor): Promise<boolean>;
  replace(
    removed: CardOpenBillKey[],
    added: CardOpenBillValue[],
    executor?: DbExecutor
  ): Promise<void>;
}
