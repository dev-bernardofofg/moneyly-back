import { spMidnightOf, spMidnightPlusDays, spParts } from '@core/helpers/dates';
import { SALARY_MATCH_DAYS } from '../recurring-transaction.constants';
import type { RecurrenceSchedule, SalaryCandidate } from '../recurring-transaction.types';

export const isMonthlyIncome = ({ type, frequency }: Pick<SalaryCandidate, 'type' | 'frequency'>) =>
  type === 'income' && frequency === 'monthly';

export const salaryCandidates = <T extends SalaryCandidate>(recurrences: T[]): T[] =>
  recurrences
    .filter((rec) => rec.isActive && isMonthlyIncome(rec))
    .sort((a, b) => Number(b.amount) - Number(a.amount));

export const pickSalaryRecurrence = <T extends SalaryCandidate>(recurrences: T[]): T | null => {
  const [salary] = salaryCandidates(recurrences);
  return salary || null;
};

// Só o dia do mês conta, sem startDate nem parcelas: salário de antes do cadastro da recorrência
// também tem a ocorrência que ele paga.
export const salaryOccurrenceNear = (
  recurrence: Pick<RecurrenceSchedule, 'dayOfMonth' | 'nextExecution'>,
  date: Date
): Date | null => {
  let dayOfMonth = spParts(recurrence.nextExecution).day;
  if (recurrence.dayOfMonth != null) dayOfMonth = recurrence.dayOfMonth;

  const { year, month, day } = spParts(date);
  const from = spMidnightPlusDays(year, month, day, -SALARY_MATCH_DAYS).getTime();
  const until = spMidnightPlusDays(year, month, day, SALARY_MATCH_DAYS).getTime();
  const distance = (occurrence: Date) => Math.abs(occurrence.getTime() - date.getTime());

  const [nearest] = [-1, 0, 1]
    .map((offset) => spMidnightOf(year, month + offset, dayOfMonth))
    .filter((occurrence) => occurrence.getTime() >= from && occurrence.getTime() <= until)
    .sort((a, b) => distance(a) - distance(b));
  return nearest || null;
};
