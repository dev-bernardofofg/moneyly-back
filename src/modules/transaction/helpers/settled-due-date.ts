import { DAY_MS } from '@core/helpers/dates.constants';
import type { Account } from '@infra/db/schema.types';
import { closedDueDates, nearestDueDate } from '@modules/account/helpers/billing-date';
import { BILL_PAYMENT_MAX_GAP_DAYS } from '../transaction.constants';
import type { ImportedBillPayment, ProjectedInstallment } from '../transaction.types';
import { settleableBillTotal } from '../use-cases/bill-total.use-case';

/**
 * Fatura que o pagamento quita, entre os vencimentos vizinhos já fechados na data dele: a de total
 * igual ao valor; senão a de vencimento mais próximo, desde que o valor cubra o total dela.
 * Fatura com total só de parcelas previstas (null) não casa: o valor real pode ser maior.
 * Pagamento de fatura ainda aberta é antecipação, e valor menor que o total é pagamento parcial:
 * não marca (null).
 */
export const settledDueDate = async (
  userId: string,
  card: Account,
  payment: ImportedBillPayment,
  installments: ProjectedInstallment[]
) => {
  const dueDates = closedDueDates(card, payment.date);
  const totals = await Promise.all(
    dueDates.map((due) => settleableBillTotal(userId, card, due, installments))
  );

  const exact = dueDates.find((_, index) => totals[index] === payment.amount);
  if (exact) return exact;

  const gap = (due: Date) => Math.abs(due.getTime() - payment.date.getTime());
  const [nearest] = [...dueDates].sort((a, b) => gap(a) - gap(b));
  if (!nearest || gap(nearest) > BILL_PAYMENT_MAX_GAP_DAYS * DAY_MS) return null;
  const nearestTotal = totals[dueDates.indexOf(nearest)];
  if (nearestTotal === undefined || nearestTotal === null) return null;
  // Vencimento aberto mais perto e fechada sem nada a cobrar: é antecipação, não atraso.
  const openIsNearer = nearestDueDate(card.dueDay!, payment.date).getTime() !== nearest.getTime();
  if (openIsNearer && nearestTotal === 0) return null;
  return payment.amount >= nearestTotal ? nearest : null;
};
