import type { FinancialPeriod } from '@infra/db/schema.types';
import type {
  CreateFinancialPeriodData,
  StoredFinancialPeriodWithTransactionCount,
  UserPeriodDays,
} from '../financial-period.types';

export interface IFinancialPeriodRepository {
  create(data: CreateFinancialPeriodData): Promise<FinancialPeriod>;
  findByUserAndDateRange(
    userId: string,
    startDate: Date,
    endDate: Date
  ): Promise<FinancialPeriod[]>;
  deactivatePeriods(userId: string): Promise<void>;
  findOrCreatePeriod(userId: string, startDate: Date, endDate: Date): Promise<FinancialPeriod>;
  findAllByUserWithTransactionCount(
    userId: string,
    includeInactive?: boolean
  ): Promise<StoredFinancialPeriodWithTransactionCount[]>;
  findById(periodId: string, userId: string): Promise<FinancialPeriod | undefined>;
  findUserPeriodDays(userId: string): Promise<UserPeriodDays | undefined>;
}
