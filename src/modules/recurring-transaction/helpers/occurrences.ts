import { spMidnightOf, spMidnightPlusDays, spParts } from '@core/helpers/dates';
import { calculateNextExecution } from './execution-dates';
import { salaryCandidates } from './salary-occurrence';
import type {
  OvertimeMonth,
  RecurrenceSchedule,
  SalaryCandidate,
  SalaryOccurrence,
} from '../recurring-transaction.types';

const MAX_OCCURRENCE_ITERATIONS = 5000;
const FAR_FUTURE = new Date(8640000000000000);

const stepBack = (rec: RecurrenceSchedule, from: Date): Date => {
  const { year, month, day } = spParts(from);

  switch (rec.frequency) {
    case 'daily':
      return spMidnightPlusDays(year, month, day, -1);
    case 'weekly':
      return spMidnightPlusDays(year, month, day, -7);
    case 'monthly':
      return spMidnightOf(year, month - 1, rec.dayOfMonth == null ? day : rec.dayOfMonth);
    case 'yearly':
      return spMidnightOf(year - 1, month, rec.dayOfMonth == null ? day : rec.dayOfMonth);
  }
};

/** Datas da recorrência em (after, before), limites exclusivos. */
export function occurrencesBetween(
  rec: RecurrenceSchedule,
  after: Date,
  before: Date,
  limit = Number.POSITIVE_INFINITY
): Date[] {
  const afterMs = after.getTime();
  const beforeMs = before.getTime();
  const nextMs = rec.nextExecution.getTime();
  // Início futuro grava nextExecution = startDate: sem esse piso, o passo para trás inventa datas.
  let firstDate = rec.nextExecution;
  if (rec.startDate != null) firstDate = rec.startDate;
  const firstMs = firstDate.getTime();

  // O cron já avançou nextExecution: entre startDate e ele estão as ocorrências reais passadas.
  let cursor = rec.nextExecution;
  for (let i = 0; i < MAX_OCCURRENCE_ITERATIONS && cursor.getTime() > afterMs; i++) {
    const previous = stepBack(rec, cursor);
    if (previous.getTime() >= cursor.getTime() || previous.getTime() < firstMs) break;
    cursor = previous;
  }

  // Só datas a partir de nextExecution consomem parcelas; as anteriores já estão em executedInstallments.
  let remaining =
    rec.totalInstallments === null
      ? Number.POSITIVE_INFINITY
      : rec.totalInstallments - rec.executedInstallments;

  const dates: Date[] = [];
  for (let i = 0; i < MAX_OCCURRENCE_ITERATIONS; i++) {
    const ms = cursor.getTime();
    if (ms >= beforeMs) break;

    const consumesInstallment = ms >= nextMs;
    if (consumesInstallment && remaining <= 0) break;

    if (ms > afterMs && ms >= firstMs) {
      dates.push(cursor);
      if (dates.length >= limit) break;
    }
    if (consumesInstallment) remaining--;

    const next = calculateNextExecution(rec.frequency, rec.dayOfMonth, rec.dayOfWeek, cursor);
    if (next.getTime() <= ms) break;
    cursor = next;
  }

  return dates;
}

// Ocorrência já paga por uma entrada ligada sai da busca: o dinheiro está no saldo e a janela
// do Saldo Livre precisa seguir para a próxima.
export function findSalary<T extends SalaryCandidate>(
  recurrences: T[],
  now: Date,
  isPaid?: (recurrence: T, date: Date) => boolean
): SalaryOccurrence<T> | null {
  for (const recurrence of salaryCandidates(recurrences)) {
    let after = now;
    for (let i = 0; i < MAX_OCCURRENCE_ITERATIONS; i++) {
      const [date] = occurrencesBetween(recurrence, after, FAR_FUTURE, 1);
      if (!date) break;
      if (!isPaid || !isPaid(recurrence, date)) return { recurrence, date };
      after = date;
    }
  }
  return null;
}

export function overtimeMonthForSalary(salaryDate: Date): OvertimeMonth {
  const { year, month } = spParts(salaryDate);
  const previous = new Date(Date.UTC(year, month - 1, 1));
  return { month: previous.getUTCMonth() + 1, year: previous.getUTCFullYear() };
}
