import type { db } from '@infra/db';
import type {
  Account,
  RecurringTransaction,
  FinancialPeriod as StoredFinancialPeriod,
  Transaction,
} from '@infra/db/schema.types';

export interface FinancialPeriod {
  startDate: Date;
  endDate: Date;
}

export type PeriodRange = FinancialPeriod;

export type DbTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export type DbExecutor = typeof db | DbTransaction;

export type TimelinePeriod = Pick<
  StoredFinancialPeriod,
  'id' | 'startDate' | 'endDate' | 'expectedEnd' | 'isActive'
>;

export interface PeriodWindow extends PeriodRange {
  id: string;
}

// Período que concorre com outros sobrepostos: sem estado conhecido, perde para o aberto e o ativo.
export type PeriodChoice = PeriodRange &
  Partial<Pick<StoredFinancialPeriod, 'expectedEnd' | 'isActive'>>;

export interface ExtensionPlan {
  open: PeriodWindow;
  // Futuros inteiros dentro do novo fim: as linhas vão para o aberto e eles saem.
  absorbedIds: string[];
  // Futuro cortado pelo novo fim: passa a começar nele, com o mesmo id.
  clipped: PeriodWindow[];
}

export type RebucketRow = Pick<Transaction, 'id' | 'periodId' | 'date' | 'billDueDate'> & {
  accountType: Account['type'];
  closingDay: Account['closingDay'];
  dueDay: Account['dueDay'];
  recurrenceType: RecurringTransaction['type'] | null;
  recurrenceFrequency: RecurringTransaction['frequency'] | null;
  dayOfMonth: RecurringTransaction['dayOfMonth'];
  nextExecution: RecurringTransaction['nextExecution'] | null;
};

export interface PeriodMove {
  periodId: string;
  ids: string[];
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
