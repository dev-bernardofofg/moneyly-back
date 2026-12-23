import type { NewBillPaymentOutflow } from '@infra/db/schema.types';
import type { DbExecutor } from '@modules/financial-period/financial-period.types';

export interface IBillPaymentOutflowRepository {
  createMany(rows: NewBillPaymentOutflow[], executor?: DbExecutor): Promise<void>;
  findExternalIds(userId: string, externalIds: string[]): Promise<string[]>;
  sumAfter(userId: string, accountId: string, cutoff: Date): Promise<number>;
}
