import type { NewCdiRate } from '@infra/db/schema.types';
import type { CdiRate } from '../market-rate.types';

export interface ICdiRateRepository {
  findLatestDate(): Promise<Date | null>;
  upsertMany(rates: NewCdiRate[]): Promise<void>;
  findSince(since: Date): Promise<CdiRate[]>;
}
