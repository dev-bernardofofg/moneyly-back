import type { NewTransfer, Transfer } from '@infra/db/schema.types';
import type { DbExecutor } from '@modules/financial-period';
import type { ILinkImportedTransfer } from '../transfer.types';

export interface ITransferRepository {
  create(data: Omit<NewTransfer, 'id' | 'createdAt'>, executor?: DbExecutor): Promise<Transfer>;
  createOnce(data: Omit<NewTransfer, 'id' | 'createdAt'>): Promise<Transfer | null>;
  findByIdempotencyKey(userId: string, key: string): Promise<Transfer | null>;
  findByIdAndUserId(id: string, userId: string): Promise<Transfer | null>;
  findInRange(userId: string, start: Date, end: Date): Promise<Transfer[]>;
  findSince(userId: string, since: Date, before?: Date): Promise<Transfer[]>;
  findExternalIds(userId: string, externalIds: string[]): Promise<string[]>;
  linkImported(
    id: string,
    userId: string,
    data: ILinkImportedTransfer,
    executor?: DbExecutor
  ): Promise<boolean>;
  delete(id: string, userId: string): Promise<boolean>;
}
