import { occurrencesBetween } from '@modules/recurring-transaction/helpers/occurrences';
import { salaryOccurrenceNear } from '@modules/recurring-transaction/helpers/salary-occurrence';
import { ISO_DATE_LENGTH } from '../overview.constants';
import type { RecurrenceSchedule } from '@modules/recurring-transaction/recurring-transaction.types';
import type { LinkedTransaction, OccurrenceRecurrence } from '../overview.types';

export const getOccurrenceKey = (recurringTransactionId: string, date: Date | string) =>
  `${recurringTransactionId}:${new Date(date).toISOString().slice(0, ISO_DATE_LENGTH)}`;

// Entrada ligada a uma recorrência ocupa a ocorrência que ela paga: salário que cai dois dias
// antes não pode somar como realizado e continuar previsto.
export const materializedOccurrenceKeys = (
  transactions: LinkedTransaction[],
  recurrences: OccurrenceRecurrence[]
): Set<string> => {
  const byId = new Map(recurrences.map((recurrence) => [recurrence.id, recurrence]));
  const keys = new Set<string>();
  for (const { recurringTransactionId, date } of transactions) {
    if (!recurringTransactionId) continue;
    const recurrence = byId.get(recurringTransactionId);
    let occurrence: Date | null = null;
    // Só recorrência mensal tem "dia do mês"; nas outras vale a data do lançamento.
    if (recurrence && recurrence.frequency === 'monthly') {
      occurrence = salaryOccurrenceNear(recurrence, date);
    }
    keys.add(getOccurrenceKey(recurringTransactionId, occurrence || date));
  }
  return keys;
};

// Ocorrência paga por entrada ligada já está no saldo: prevê-la de novo contaria o dinheiro duas vezes.
export const unpaidOccurrences = (
  recurrence: RecurrenceSchedule & Pick<OccurrenceRecurrence, 'id'>,
  after: Date,
  before: Date,
  paidKeys: Set<string>
): Date[] =>
  occurrencesBetween(recurrence, after, before).filter(
    (date) => !paidKeys.has(getOccurrenceKey(recurrence.id, date))
  );
