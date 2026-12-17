import type { PeriodDays, PeriodRange } from '@modules/financial-period/financial-period.types';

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
// boundary: não dá para saber onde o período termina. open: mais de um período aberto.
export type ConflictReason = 'overlap' | 'gap' | 'boundary' | 'open';

export interface TimelineConflict {
  id: string;
  reason: ConflictReason;
}

export interface EndUpdate {
  id: string;
  endDate: Date;
}

export interface NotificationMove {
  fromId: string;
  toId: string | null;
}

export interface NotificationCounts {
  moved: number;
  detached: number;
}

export interface TimelinePlan {
  openId: string | null;
  expectedEnd: Date | null;
  deleteIds: string[];
  conflicts: TimelineConflict[];
  endUpdates: EndUpdate[];
  notificationMoves: NotificationMove[];
  fills: PeriodRange[];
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
  days: PeriodDays;
}

export interface OpenPeriodsResult {
  periods: TimelinePeriod[];
  periodsAfter: TimelinePeriod[];
  plan: TimelinePlan;
  before: PeriodTotal[];
  after: PeriodTotal[];
  notifications: NotificationCounts;
}

export interface ResultHolder {
  result?: OpenPeriodsResult;
}
