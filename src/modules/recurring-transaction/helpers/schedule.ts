import { calculateNextExecution } from './execution-dates';
import type { AdvanceableSchedule, AdvancedSchedule } from '../recurring-transaction.types';

const MAX_ADVANCE_ITERATIONS = 5000;

/** Passa pelas ocorrências até `until` (inclusive) sem nunca ultrapassar a última parcela. */
export function advanceSchedule(rec: AdvanceableSchedule, until: Date): AdvancedSchedule {
  const remaining =
    rec.totalInstallments === null
      ? Number.POSITIVE_INFINITY
      : Math.max(rec.totalInstallments - rec.executedInstallments, 0);

  let nextExecution = rec.nextExecution;
  let advanced = 0;
  while (
    advanced < remaining &&
    advanced < MAX_ADVANCE_ITERATIONS &&
    nextExecution.getTime() <= until.getTime()
  ) {
    nextExecution = calculateNextExecution(
      rec.frequency,
      rec.dayOfMonth,
      rec.dayOfWeek,
      nextExecution
    );
    advanced++;
  }

  return { nextExecution, advanced };
}
