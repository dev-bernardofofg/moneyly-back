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
> &
  Partial<Pick<StoredFinancialPeriod, 'previousExpectedEnd'>>;

export interface PeriodWindow extends PeriodRange {
  id: string;
}

export type PeriodOpenState = Pick<StoredFinancialPeriod, 'expectedEnd' | 'previousExpectedEnd'>;

export type StatedPeriod = PeriodWindow & Pick<StoredFinancialPeriod, 'expectedEnd'>;

export type SavedPeriod = PeriodWindow & PeriodOpenState;

export interface OpenTimeline {
  timeline: StoredFinancialPeriod[];
  open: StoredFinancialPeriod;
}

export interface OpenRange extends PeriodRange {
  expectedEnd: Date;
}

export interface PlannedPeriod extends PeriodRange, PeriodOpenState {
  // Nulo: período novo, inserido antes de recalcular as linhas.
  id: string | null;
}

export interface TimelineEdit {
  // Trecho refeito da linha do tempo, em ordem; o que vem antes dele não muda.
  periods: PlannedPeriod[];
  sourceIds: string[];
  // Saem depois de vazios; as notificações vão para o período aberto.
  dropIds: string[];
  // Fechamentos mais antigos deixam de poder ser desfeitos.
  clearPreviousIds: string[];
}

export interface ClosePeriodInput {
  lastDay: Date;
  expectedEnd: Date;
}

export interface StartPeriodInput {
  startDate: Date;
  expectedEnd: Date;
}

export interface PeriodState extends PeriodRange {
  id: string;
  label: string;
  isOpen: boolean;
  expectedEnd: Date | null;
  isOverdue: boolean;
}

export interface ClosePeriodResult {
  closed: PeriodState;
  open: PeriodState;
}

export interface IWrittenRow {
  id: string;
  userId: string;
}

export type RebucketScope = { periodIds: string[] } | { rowIds: string[] };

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
