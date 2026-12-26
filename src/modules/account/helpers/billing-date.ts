import { spMidnightOf, spParts } from '@core/helpers/dates';
import type { Account } from '@infra/db/schema.types';
import type { PeriodRange } from '@modules/financial-period';

/**
 * Vencimento da fatura que recebe uma compra. Compra no dia do fechamento ou depois cai
 * na fatura seguinte; vencimento com dia <= fechamento vence no mês após o fechamento.
 * Dia além do fim do mês vira o último dia (spMidnightOf).
 */
export function invoiceDueDate(purchase: Date, closingDay: number, dueDay: number): Date {
  const { year, month, day } = spParts(purchase);
  // Fechamento 30 em fevereiro é dia 28: a compra do dia 28 já cai na fatura seguinte.
  const effectiveClosingDay = spParts(spMidnightOf(year, month, closingDay)).day;
  const closingMonth = day < effectiveClosingDay ? month : month + 1;
  const dueMonth = dueDay > closingDay ? closingMonth : closingMonth + 1;
  return spMidnightOf(year, dueMonth, dueDay);
}

/** Fechamento da fatura que vence em `due`: o inverso de invoiceDueDate. */
export function closingDateOf(due: Date, closingDay: number, dueDay: number): Date {
  const { year, month } = spParts(due);
  // O mês sai dos dias do cartão: o dia de `due` pode ter sido cortado no fim do mês.
  const closingMonth = dueDay > closingDay ? month : month - 1;
  return spMidnightOf(year, closingMonth, closingDay);
}

/** Vencimento de cada fatura que fecha em [startDate, endDate): período curto pode não ter nenhuma. */
export function duesClosingIn(
  { closingDay, dueDay }: Pick<Account, 'closingDay' | 'dueDay'>,
  { startDate, endDate }: PeriodRange
): Date[] {
  if (!closingDay || !dueDay) return [];
  const { year, month } = spParts(startDate);
  const dueOffset = dueDay > closingDay ? 0 : 1;
  const dues: Date[] = [];
  for (let offset = 0; spMidnightOf(year, month + offset, closingDay) < endDate; offset++) {
    const closing = spMidnightOf(year, month + offset, closingDay);
    if (closing >= startDate) dues.push(spMidnightOf(year, month + offset + dueOffset, dueDay));
  }
  return dues;
}

// Ciclo da única fatura que fecha no período, com o fechamento exclusivo. Com duas, as linhas do
// período misturam ciclos.
export function billCycleIn(
  card: Pick<Account, 'closingDay' | 'dueDay'>,
  period: PeriodRange
): PeriodRange | null {
  const dues = duesClosingIn(card, period);
  if (dues.length !== 1) return null;
  const closing = closingDateOf(dues[0]!, card.closingDay!, card.dueDay!);
  const { year, month } = spParts(closing);
  return { startDate: spMidnightOf(year, month - 1, card.closingDay!), endDate: closing };
}

/** Vencimento gravado na compra: só cartão com fechamento e vencimento tem fatura. */
export function billDueDateFor(
  account: Pick<Account, 'type' | 'closingDay' | 'dueDay'>,
  date: Date
): Date | null {
  if (account.type !== 'credit_card' || !account.closingDay || !account.dueDay) return null;
  return invoiceDueDate(date, account.closingDay, account.dueDay);
}

/**
 * Vencimento de uma fatura já gravada quando os dias do cartão mudam: ela segue sendo a que
 * fecha no mesmo mês. Manter o mês do vencimento partiria o ciclo ao meio quando o dia do
 * vencimento cruza o do fechamento.
 */
export function rebilledDueDate(
  due: Date,
  before: Pick<Account, 'closingDay' | 'dueDay'>,
  after: Pick<Account, 'closingDay' | 'dueDay'>
): Date | null {
  if (!before.closingDay || !before.dueDay || !after.closingDay || !after.dueDay) return null;
  const { year, month } = spParts(closingDateOf(due, before.closingDay, before.dueDay));
  const dueMonth = after.dueDay > after.closingDay ? month : month + 1;
  return spMidnightOf(year, dueMonth, after.dueDay);
}

/** Fatura já fechada na data: uma compra nesse dia cairia num vencimento posterior. */
export function isBillClosed(due: Date, date: Date, closingDay: number, dueDay: number): boolean {
  return invoiceDueDate(date, closingDay, dueDay).getTime() > due.getTime();
}

/** Data de caixa: vencimento da fatura no cartão, a própria data na conta. O período é periodDateFor. */
export function billingDateFor(
  account: Pick<Account, 'type' | 'closingDay' | 'dueDay'>,
  date: Date
): Date {
  const due = billDueDateFor(account, date);
  if (due) return due;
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

// Fatura de um PDF: o arquivo pode trazer o vencimento empurrado (fim de semana), e ela fica no
// dia do cartão. Gravação e conciliação têm de chegar à mesma data.
export function statementDueOf(
  { type, closingDay, dueDay }: Pick<Account, 'type' | 'closingDay' | 'dueDay'>,
  fileDue: Date
): Date | null {
  if (type !== 'credit_card' || !closingDay || !dueDay) return null;
  return nearestDueDate(dueDay, fileDue);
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
