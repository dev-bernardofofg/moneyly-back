import { closingDateOf } from '@modules/account/helpers/billing-date';
import { isMonthlyIncome } from '@modules/recurring-transaction/helpers/salary-occurrence';
import { salaryPeriodDate } from '@modules/transaction/helpers/period-date';
import type { PeriodMove, PeriodWindow, RebucketRow } from '../financial-period.types';
import { containing } from './timeline';

/** Data que decide o período de uma linha gravada: a mesma regra da escrita, com a fatura gravada. */
export function referenceDateOf(row: RebucketRow): Date {
  if (row.accountType === 'credit_card') {
    if (!row.billDueDate || !row.closingDay || !row.dueDay) return row.date;
    return closingDateOf(row.billDueDate, row.closingDay, row.dueDay);
  }
  const { recurrenceType, recurrenceFrequency, dayOfMonth, nextExecution } = row;
  if (!recurrenceType || !recurrenceFrequency || !nextExecution) return row.date;
  if (!isMonthlyIncome({ type: recurrenceType, frequency: recurrenceFrequency })) return row.date;
  return salaryPeriodDate({ dayOfMonth, nextExecution }, row.date);
}

/**
 * Período de cada linha dentro da janela recalculada. Referência fora dela (linha gravada por uma
 * regra antiga) fica na ponta mais próxima: a linha não sai da janela que a continha.
 */
export function planMoves(rows: RebucketRow[], window: PeriodWindow[]): PeriodMove[] {
  const sorted = [...window].sort((a, b) => a.startDate.getTime() - b.startDate.getTime());
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  if (!first || !last) return [];

  const moves = new Map<string, string[]>();
  for (const row of rows) {
    const date = referenceDateOf(row);
    let target = containing(sorted, date);
    if (!target) target = date < first.startDate ? first : last;
    if (target.id === row.periodId) continue;
    let ids = moves.get(target.id);
    if (!ids) ids = [];
    ids.push(row.id);
    moves.set(target.id, ids);
  }
  return [...moves].map(([periodId, ids]) => ({ periodId, ids }));
}
