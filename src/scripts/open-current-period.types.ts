import type { PeriodRange } from '@modules/financial-period/financial-period.types';

export type { DbTransaction } from './convert-savings-moves.types';

export interface OpenPeriodsOptions {
  confirm: boolean;
}

export interface ScriptArgs extends OpenPeriodsOptions {
  email: string;
}

export interface TimelinePeriod extends PeriodRange {
  id: string;
  expectedEnd: Date | null;
}

export interface TimelineActivity {
  transactionPeriodIds: string[];
  // Fechamento de cada fatura informada: ela não grava período.
  billDates: Date[];
}

// overlap: divide dias com um período da linha do tempo. gap: não encosta nela.
export type ConflictReason = 'overlap' | 'gap';

export interface TimelineConflict {
  id: string;
  reason: ConflictReason;
}

export interface EndUpdate {
  id: string;
  endDate: Date;
}

export interface TimelinePlan {
  openId: string | null;
  expectedEnd: Date | null;
  deleteIds: string[];
  conflicts: TimelineConflict[];
  endUpdates: EndUpdate[];
}

export interface PeriodTotal {
  periodId: string | null;
  count: number;
  income: number;
  expense: number;
}

export interface LoadedTimeline {
  userId: string;
  periods: TimelinePeriod[];
  activity: TimelineActivity;
}

export interface OpenPeriodsResult {
  periods: TimelinePeriod[];
  periodsAfter: TimelinePeriod[];
  plan: TimelinePlan;
  before: PeriodTotal[];
  after: PeriodTotal[];
}
