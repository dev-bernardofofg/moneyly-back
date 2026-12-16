import type { FinancialPeriod, PeriodDays } from '@modules/financial-period/financial-period.types';

export type { DbTransaction } from './convert-savings-moves.types';

export type { FinancialPeriod, PeriodDays };

export interface BackfillOptions {
  confirm: boolean;
}

export interface BackfillCard {
  id: string;
  closingDay: number | null;
  dueDay: number | null;
}

export interface BackfillSourceCard extends BackfillCard {
  name: string;
}

export interface BackfillRow {
  id: string;
  accountId: string;
  // Nulos quando a linha não tem período.
  startDate: Date | null;
  endDate: Date | null;
}

export interface BackfillSourceRow extends BackfillRow {
  type: 'income' | 'expense';
  title: string;
  amount: number;
  date: Date;
  billDueDate: Date | null;
}

export type UnresolvedReason = 'no-due' | 'two-dues';

export interface BackfillUpdate {
  id: string;
  billDueDate: Date;
}

export interface UnresolvedRow {
  id: string;
  reason: UnresolvedReason;
}

export interface BackfillPlan {
  updates: BackfillUpdate[];
  unresolved: UnresolvedRow[];
}

export interface DueGroup {
  billDueDate: Date;
  ids: string[];
}

export interface BillSummary {
  accountId: string;
  billDueDate: Date;
  total: number;
  count: number;
}

export interface RewrittenRow {
  id: string;
  previous: Date;
  billDueDate: Date;
}

export interface BackfillSource {
  userId: string;
  cards: BackfillSourceCard[];
  rows: BackfillSourceRow[];
  days: PeriodDays;
}

export interface BackfillResult {
  cards: BackfillSourceCard[];
  rows: BackfillSourceRow[];
  plan: BackfillPlan;
  startDay: number;
}

export interface ScriptArgs extends BackfillOptions {
  email: string;
  periods: boolean;
  revert: boolean;
}

export interface PeriodOptions extends BackfillOptions {
  revert: boolean;
}

// Data da fatura que decide o período da linha.
export type PeriodTarget = 'closing' | 'billDue';

export interface PeriodMove {
  id: string;
  period: FinancialPeriod;
}

export interface PeriodPlan {
  moves: PeriodMove[];
  // Linhas de cartão sem fatura gravada: ficam onde estão.
  skipped: string[];
}

export interface PeriodGroup {
  period: FinancialPeriod;
  ids: string[];
}

export interface PeriodTotal {
  period: FinancialPeriod;
  before: number;
  after: number;
}

export interface PeriodMoveResult {
  cards: BackfillSourceCard[];
  rows: BackfillSourceRow[];
  plan: PeriodPlan;
}
