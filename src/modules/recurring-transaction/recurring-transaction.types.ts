import type { z } from 'zod';
import type { RecurringTransaction, Transaction } from '@infra/db/schema.types';
import type {
  fromSubscriptionSchema,
  recurringTransactionSchema,
  recurringTransactionQuerySchema,
  recurringTransactionUpdateSchema,
} from './schemas/recurring-transaction.schema';

export type RecurringFrequency = 'daily' | 'weekly' | 'monthly' | 'yearly';

export interface CreateRecurringTransactionInput {
  type: 'income' | 'expense';
  title: string;
  amount: number;
  categoryId: string;
  accountId?: string | null;
  frequency: RecurringFrequency;
  dayOfMonth?: number;
  dayOfWeek?: number;
  description?: string;
  totalInstallments?: number;
  startDate?: Date;
  idempotencyKey?: string;
  statementKey?: string;
}

export interface UpdateRecurringTransactionInput {
  title?: string;
  amount?: number;
  categoryId?: string;
  accountId?: string | null;
  frequency?: RecurringFrequency;
  dayOfMonth?: number;
  dayOfWeek?: number;
  description?: string;
  isActive?: boolean;
  totalInstallments?: number;
}

export type CreateRecurringTransactionBody = z.infer<typeof recurringTransactionSchema>;
export type UpdateRecurringTransactionBody = z.infer<typeof recurringTransactionUpdateSchema>;
export type FromSubscriptionBody = z.infer<typeof fromSubscriptionSchema>;

export interface RecurrenceSchedule {
  frequency: RecurringFrequency;
  dayOfMonth: number | null;
  dayOfWeek: number | null;
  nextExecution: Date;
  startDate: Date | null;
  totalInstallments: number | null;
  executedInstallments: number;
}

export interface SalaryCandidate extends RecurrenceSchedule {
  id: string;
  type: string;
  isActive: boolean;
  amount: number | string;
}

export interface SalaryOccurrence<T> {
  recurrence: T;
  date: Date;
}

export interface OvertimeMonth {
  month: number;
  year: number;
}

export interface AdvanceableSchedule {
  frequency: RecurringFrequency;
  dayOfMonth: number | null;
  dayOfWeek: number | null;
  nextExecution: Date;
  totalInstallments: number | null;
  executedInstallments: number;
}

export interface AdvancedSchedule {
  nextExecution: Date;
  advanced: number;
}

export type RecurringTransactionQuery = z.infer<typeof recurringTransactionQuerySchema>;

export type LinkedTransaction = Pick<Transaction, 'recurringTransactionId' | 'date'>;

export type OccurrenceRecurrence = Pick<
  RecurringTransaction,
  'id' | 'dayOfMonth' | 'nextExecution' | 'frequency'
>;

export interface PaymentRow {
  id: string;
  title: string;
  amount: number;
  date: Date;
  accountId: string;
}

export interface PaymentMatchInput {
  rows: PaymentRow[];
  recurrences: RecurringTransaction[];
  defaultAccountId: string | null;
  // A previsão joga a recorrência de conta desativada na padrão.
  activeAccountIds: Set<string>;
  paidKeys: Set<string>;
}

export type IPaymentAccounts = Pick<PaymentMatchInput, 'defaultAccountId' | 'activeAccountIds'>;

export interface IKeyed<T> {
  item: T;
  key: string;
}

export interface IKeyedRow extends IKeyed<PaymentRow> {
  isInstallment: boolean;
}

export interface IPaymentPair {
  rowId: string;
  recurrenceId: string;
  occurrenceKey: string;
  distance: number;
  difference: number;
}

export interface ILastPayment {
  occurrenceDate: string;
  date: string;
  amount: number;
}

export interface IRecurringTransactionListItem extends RecurringTransaction {
  lastPayment: ILastPayment | null;
}
