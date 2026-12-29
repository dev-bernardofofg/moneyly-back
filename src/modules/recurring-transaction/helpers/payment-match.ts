import type { RecurringTransaction } from '@infra/db/schema.types';
// Arquivo direto: o index de transaction importa este módulo de volta.
import { recurrenceKey, titleKey } from '@modules/transaction/helpers/title-key';
import { PAYMENT_AMOUNT_TOLERANCE } from '../recurring-transaction.constants';
import type { PaymentMatchInput, IPaymentPair, PaymentRow } from '../recurring-transaction.types';
import { getOccurrenceKey } from './occurrence-key';
import { salaryOccurrenceNear } from './salary-occurrence';

export const isPayableRecurrence = ({ isActive, type, frequency }: RecurringTransaction) =>
  isActive && type === 'expense' && frequency === 'monthly';

const pairOf = (
  row: PaymentRow,
  recurrence: RecurringTransaction,
  defaultAccountId: string | null
): IPaymentPair | null => {
  let accountId = defaultAccountId;
  if (recurrence.accountId) accountId = recurrence.accountId;
  if (accountId !== row.accountId) return null;

  // Chave vazia (título só com números) não identifica cobrança nenhuma.
  const key = titleKey(row.title);
  if (!key || key !== recurrenceKey(recurrence)) return null;

  const amount = Number(recurrence.amount);
  const difference = Math.abs(row.amount - amount);
  if (difference > amount * PAYMENT_AMOUNT_TOLERANCE) return null;

  const occurrence = salaryOccurrenceNear(recurrence, row.date);
  if (!occurrence) return null;

  return {
    rowId: row.id,
    recurrenceId: recurrence.id,
    occurrenceKey: getOccurrenceKey(recurrence.id, occurrence),
    distance: Math.abs(occurrence.getTime() - row.date.getTime()),
    difference,
  };
};

export const matchRecurringPayments = ({
  rows,
  recurrences,
  defaultAccountId,
  paidKeys,
}: PaymentMatchInput): Map<string, string> => {
  const payable = recurrences.filter(isPayableRecurrence);
  const pairs: IPaymentPair[] = [];
  for (const row of rows) {
    for (const recurrence of payable) {
      const pair = pairOf(row, recurrence, defaultAccountId);
      if (pair) pairs.push(pair);
    }
  }
  pairs.sort((a, b) => a.distance - b.distance || a.difference - b.difference);

  const matches = new Map<string, string>();
  const taken = new Set(paidKeys);
  for (const { rowId, recurrenceId, occurrenceKey } of pairs) {
    if (matches.has(rowId) || taken.has(occurrenceKey)) continue;
    matches.set(rowId, recurrenceId);
    taken.add(occurrenceKey);
  }
  return matches;
};
