import type { RecurringTransaction } from '@infra/db/schema.types';
import type { LastLinkedRow } from '@modules/transaction';
import type { ILastPayment, IRecurringTransactionListItem } from '../recurring-transaction.types';
import { salaryOccurrenceNear } from './salary-occurrence';

const toLastPayment = (recurrence: RecurringTransaction, row: LastLinkedRow): ILastPayment => {
  let occurrence = row.date;
  if (recurrence.frequency === 'monthly') {
    const near = salaryOccurrenceNear(recurrence, row.date);
    if (near) occurrence = near;
  }
  return {
    occurrenceDate: occurrence.toISOString(),
    date: row.date.toISOString(),
    amount: row.amount,
  };
};

export const withLastPayment = (
  recurrences: RecurringTransaction[],
  rows: LastLinkedRow[]
): IRecurringTransactionListItem[] => {
  const byRecurrence = new Map(rows.map((row) => [row.recurringTransactionId, row]));
  return recurrences.map((recurrence) => {
    let lastPayment: ILastPayment | null = null;
    const row = byRecurrence.get(recurrence.id);
    if (row) lastPayment = toLastPayment(recurrence, row);
    const item: IRecurringTransactionListItem = { ...recurrence, lastPayment };
    return item;
  });
};
