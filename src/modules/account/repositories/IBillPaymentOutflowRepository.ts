import type { NewBillPaymentOutflow } from '@infra/db/schema.types';
import type { DbExecutor } from '@modules/financial-period';
import type { IBillPaymentOutflow } from '../account.types';

export interface IBillPaymentOutflowRepository {
  createMany(rows: NewBillPaymentOutflow[], executor?: DbExecutor): Promise<void>;
  findExternalIds(userId: string, externalIds: string[]): Promise<string[]>;
  findInRange(userId: string, start: Date, end: Date): Promise<IBillPaymentOutflow[]>;
  sumAfter(userId: string, accountId: string, cutoff: Date): Promise<number>;
}
