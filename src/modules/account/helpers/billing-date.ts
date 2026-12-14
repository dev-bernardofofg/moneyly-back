import { spMidnightOf, spParts } from '@core/helpers/dates';
import type { Account } from '@infra/db/schema.types';

/**
 * Vencimento da fatura que recebe uma compra. Compra no dia do fechamento ou depois cai
 * na fatura seguinte; vencimento com dia <= fechamento vence no mês após o fechamento.
 * Dia além do fim do mês vira o último dia (spMidnightOf).
 */
export function invoiceDueDate(purchase: Date, closingDay: number, dueDay: number): Date {
  const { year, month, day } = spParts(purchase);
  const closingMonth = day < closingDay ? month : month + 1;
  const dueMonth = dueDay > closingDay ? closingMonth : closingMonth + 1;
  return spMidnightOf(year, dueMonth, dueDay);
}

/** Fatura já fechada na data: uma compra nesse dia cairia num vencimento posterior. */
export function isBillClosed(due: Date, date: Date, closingDay: number, dueDay: number): boolean {
  return invoiceDueDate(date, closingDay, dueDay).getTime() > due.getTime();
}

/** Data que define o período financeiro: vencimento da fatura no cartão, a própria data na conta. */
export function billingDateFor(
  account: Pick<Account, 'type' | 'closingDay' | 'dueDay'>,
  date: Date
): Date {
  if (account.type === 'credit_card' && account.closingDay && account.dueDay) {
    return invoiceDueDate(date, account.closingDay, account.dueDay);
  }
  return date;
}

/** Vencimento do cartão que cai no período (período mensal tem um). */
export function dueDateInPeriod(dueDay: number, start: Date, end: Date): Date | null {
  const { year, month } = spParts(start);
  for (const offset of [0, 1]) {
    const due = spMidnightOf(year, month + offset, dueDay);
    if (due.getTime() >= start.getTime() && due.getTime() <= end.getTime()) return due;
  }
  return null;
}

/** Vencimento mais próximo da data: é a fatura que um pagamento nesse dia quita. */
export function nearestDueDate(dueDay: number, date: Date): Date {
  const { year, month } = spParts(date);
  return [-1, 0, 1]
    .map((offset) => spMidnightOf(year, month + offset, dueDay))
    .reduce((best, due) =>
      Math.abs(due.getTime() - date.getTime()) < Math.abs(best.getTime() - date.getTime())
        ? due
        : best
    );
}

/** Vencimentos vizinhos da data cuja fatura já fechou nela. */
export function closedDueDates(
  { closingDay, dueDay }: Pick<Account, 'closingDay' | 'dueDay'>,
  date: Date
): Date[] {
  const { year, month } = spParts(date);
  return [-1, 0, 1]
    .map((offset) => spMidnightOf(year, month + offset, dueDay!))
    .filter((due) => isBillClosed(due, date, closingDay!, dueDay!));
}

/** Vencimento mais próximo da data entre as faturas já fechadas nela: a que um pagamento quita. */
export function nearestClosedDueDate(
  card: Pick<Account, 'closingDay' | 'dueDay'>,
  date: Date
): Date | null {
  const gap = (due: Date) => Math.abs(due.getTime() - date.getTime());
  let nearest: Date | null = null;
  for (const due of closedDueDates(card, date))
    if (!nearest || gap(due) < gap(nearest)) nearest = due;
  return nearest;
}

/** Próximo vencimento a partir do dia (inclusive). */
export function nextDueDate(dueDay: number, from: Date): Date {
  const { year, month } = spParts(from);
  const thisMonth = spMidnightOf(year, month, dueDay);
  return thisMonth.getTime() >= from.getTime() ? thisMonth : spMidnightOf(year, month + 1, dueDay);
}
