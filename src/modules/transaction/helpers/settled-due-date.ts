import { spMidnightOf, spParts } from '@core/helpers/dates';
import type { Account } from '@infra/db/schema.types';
import { nearestDueDate } from '@modules/account/helpers/billing-date';
import { BILL_PAYMENT_MAX_GAP_DAYS, DAY_MS } from '../transaction.constants';
import type { ImportedBillPayment } from '../transaction.types';
import { billTotal } from '../use-cases/bill-total.use-case';

/**
 * Fatura que o pagamento quita: a de total igual ao valor entre os vencimentos vizinhos; senão a
 * de vencimento mais próximo, desde que o valor cubra o total dela. Valor menor que o total é
 * pagamento parcial ou antecipação: não marca (null).
 */
export const settledDueDate = async (
  userId: string,
  card: Account,
  payment: ImportedBillPayment
) => {
  const { year, month } = spParts(payment.date);
  const dueDates = [-1, 0, 1].map((offset) => spMidnightOf(year, month + offset, card.dueDay!));
  const totals = await Promise.all(dueDates.map((due) => billTotal(userId, card.id, due)));

  const exact = dueDates.find((_, index) => totals[index] === payment.amount);
  if (exact) return exact;

  const nearest = nearestDueDate(card.dueDay!, payment.date);
  let nearestTotal = 0;
  const foundTotal = totals[dueDates.findIndex((due) => due.getTime() === nearest.getTime())];
  if (foundTotal !== undefined) nearestTotal = foundTotal;
  if (Math.abs(nearest.getTime() - payment.date.getTime()) > BILL_PAYMENT_MAX_GAP_DAYS * DAY_MS) {
    return null;
  }
  return payment.amount >= nearestTotal ? nearest : null;
};
