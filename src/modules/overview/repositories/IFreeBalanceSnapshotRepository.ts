import type { FreeBalanceSnapshot } from '@infra/db/schema.types';
import type { IFreeBalanceSnapshotInput } from '../overview.types';

export interface IFreeBalanceSnapshotRepository {
  upsert(input: IFreeBalanceSnapshotInput): Promise<void>;
  findLatestBetween(userId: string, from: Date, to: Date): Promise<FreeBalanceSnapshot | undefined>;
}
