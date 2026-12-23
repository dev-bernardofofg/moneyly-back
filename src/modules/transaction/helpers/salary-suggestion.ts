import { SALARY_MIN_SHARE } from '@modules/recurring-transaction/recurring-transaction.constants';
import { salaryOccurrenceNear } from '@modules/recurring-transaction/helpers/salary-occurrence';
import type {
  SalaryRecurrenceInput,
  SalaryRowInput,
  SalaryRowSuggestion,
} from '../transaction.types';

// Toda entrada perto de uma ocorrência pode ser marcada como salário; só a maior de cada ocorrência
// vem sugerida, e só se a ocorrência ainda não tem salário ligado.
export const suggestSalaryRows = (
  rows: SalaryRowInput[],
  recurrence: SalaryRecurrenceInput | null,
  linkedOccurrences: Date[]
): Map<string, SalaryRowSuggestion> => {
  const suggestions = new Map<string, SalaryRowSuggestion>();
  if (!recurrence) return suggestions;

  const largestByOccurrence = new Map<number, SalaryRowInput>();
  for (const row of rows) {
    if (row.type !== 'income') continue;
    const occurrenceDate = salaryOccurrenceNear(recurrence, row.date);
    if (!occurrenceDate) continue;
    suggestions.set(row.externalId, { occurrenceDate, suggested: false });
    if (row.canSuggest === false) continue;
    const largest = largestByOccurrence.get(occurrenceDate.getTime());
    if (!largest || row.amount > largest.amount) {
      largestByOccurrence.set(occurrenceDate.getTime(), row);
    }
  }

  const minimum = Number(recurrence.amount) * SALARY_MIN_SHARE;
  const linked = new Set(linkedOccurrences.map((date) => date.getTime()));
  for (const [occurrence, row] of largestByOccurrence) {
    if (row.amount < minimum || linked.has(occurrence)) continue;
    suggestions.get(row.externalId)!.suggested = true;
  }
  return suggestions;
};
