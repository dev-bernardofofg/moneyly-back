import { ISO_DATE_LENGTH } from '../recurring-transaction.constants';
import type {
  LinkedTransaction,
  OccurrenceRecurrence,
  RecurrenceSchedule,
} from '../recurring-transaction.types';
import { occurrencesBetween } from './occurrences';
import { salaryOccurrenceNear } from './salary-occurrence';

export const getOccurrenceKey = (recurringTransactionId: string, date: Date | string) =>
  `${recurringTransactionId}:${new Date(date).toISOString().slice(0, ISO_DATE_LENGTH)}`;

// Lançamento ligado (salário ou conta paga) ocupa a ocorrência que paga: o que sai dois dias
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

// Ocorrência paga por lançamento ligado já está no saldo: prevê-la de novo contaria o dinheiro duas vezes.
export const unpaidOccurrences = (
  recurrence: RecurrenceSchedule & Pick<OccurrenceRecurrence, 'id'>,
  after: Date,
  before: Date,
  paidKeys: Set<string>
): Date[] =>
  occurrencesBetween(recurrence, after, before).filter(
    (date) => !paidKeys.has(getOccurrenceKey(recurrence.id, date))
  );
