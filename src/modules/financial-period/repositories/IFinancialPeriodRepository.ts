import type { FinancialPeriod } from '@infra/db/schema.types';
import type {
  DbExecutor,
  DbTransaction,
  PeriodRange,
  PeriodWindow,
  RebucketRow,
  StoredFinancialPeriodWithTransactionCount,
  UserPeriodDays,
} from '../financial-period.types';

export interface IFinancialPeriodRepository {
  findOpen(userId: string): Promise<FinancialPeriod | undefined>;
  findTimeline(userId: string, executor?: DbExecutor): Promise<FinancialPeriod[]>;
  lockTimeline(tx: DbTransaction, userId: string): Promise<void>;
  withTimelineLock<T>(userId: string, work: (tx: DbTransaction) => Promise<T>): Promise<T>;
  insertPeriods(
    tx: DbTransaction,
    userId: string,
    ranges: PeriodRange[]
  ): Promise<FinancialPeriod[]>;
  setRange(tx: DbTransaction, userId: string, window: PeriodWindow): Promise<void>;
  markOpen(tx: DbTransaction, userId: string, id: string, expectedEnd: Date): Promise<void>;
  findRebucketRows(tx: DbTransaction, userId: string, periodIds: string[]): Promise<RebucketRow[]>;
  setTransactionsPeriod(
    tx: DbTransaction,
    userId: string,
    ids: string[],
    periodId: string
  ): Promise<void>;
  moveNotifications(
    tx: DbTransaction,
    userId: string,
    fromIds: string[],
    toId: string
  ): Promise<void>;
  deleteEmptyPeriods(tx: DbTransaction, userId: string, ids: string[]): Promise<number>;
  deactivatePeriods(userId: string): Promise<void>;
  findAllByUserWithTransactionCount(
    userId: string,
    includeInactive?: boolean
  ): Promise<StoredFinancialPeriodWithTransactionCount[]>;
  findById(periodId: string, userId: string): Promise<FinancialPeriod | undefined>;
  findUserPeriodDays(userId: string): Promise<UserPeriodDays | undefined>;
}
