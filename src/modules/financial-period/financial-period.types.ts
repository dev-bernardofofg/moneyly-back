import type { FinancialPeriod as StoredFinancialPeriod } from '@infra/db/schema.types';

export interface FinancialPeriod {
  startDate: Date;
  endDate: Date;
}

export type PeriodRange = FinancialPeriod;

export interface CreateFinancialPeriodData {
  userId: string;
  startDate: Date;
  endDate: Date;
  isActive: boolean;
}

export interface PeriodDays {
  financialDayStart: number;
  financialDayEnd: number;
}

export interface UserPeriodDays {
  financialDayStart: number | null;
  financialDayEnd: number | null;
}

export type StoredFinancialPeriodWithTransactionCount = StoredFinancialPeriod & {
  transactionCount: number;
};
