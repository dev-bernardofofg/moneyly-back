import type { NewBillPaymentOutflow } from '@infra/db/schema.types';
import type { DbExecutor } from '@modules/financial-period';
import type { IBillPaymentOutflow, IImportedOutflow, IOutflowRange } from '../account.types';

export interface IBillPaymentOutflowRepository {
  createMany(rows: NewBillPaymentOutflow[], executor?: DbExecutor): Promise<void>;
  findExternalIds(userId: string, externalIds: string[]): Promise<string[]>;
  findInRange(userId: string, start: Date, end: Date): Promise<IBillPaymentOutflow[]>;
  findReconcileCandidates(
    userId: string,
    accountId: string,
    range: IOutflowRange
  ): Promise<IImportedOutflow[]>;
  sumAfter(userId: string, accountId: string, cutoff: Date): Promise<number>;
}
