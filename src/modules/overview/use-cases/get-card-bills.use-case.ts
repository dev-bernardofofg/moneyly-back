import { sumAmounts } from '@core/helpers/amount';
import { spMidnight } from '@core/helpers/dates';
import { NotFoundError } from '@core/errors';
import { dueDateInPeriod } from '@modules/account/helpers/billing-date';
import { accountRepository } from '@modules/account/repositories/account.repository';
import { cardBillPaymentRepository } from '@modules/account/repositories/card-bill-payment.repository';
import { cardOpenBillRepository } from '@modules/account/repositories/card-open-bill.repository';
import { financialPeriodService } from '@modules/financial-period';
import { transactionRepository } from '@modules/transaction/repositories/transaction.repository';
import { projectedInstallments } from '@modules/transaction/use-cases/projected-installments.use-case';
import { toCardBillAmounts, toPeriodBills } from '../helpers/card-bills';
import { toMoney } from '../helpers/free-balance';
import { applyInformedBills, toInformedBills } from '../helpers/informed-bills';
import type { BillAmount } from '../overview.types';

/**
 * Faturas que vencem no período, por cartão e categoria. Compra no cartão já é gravada no período
 * do vencimento, então a soma das despesas do período mais as parcelas previstas é o que se
 * conhece da fatura; o valor informado pelo usuário vale quando for maior.
 */
export const getCardBillsUseCase = async (userId: string, periodId?: string) => {
  const period = periodId
    ? await financialPeriodService.getPeriodById(periodId, userId)
    : await financialPeriodService.ensureCurrentPeriodExists(userId);
  if (!period) throw new NotFoundError('Período não encontrado');

  const cards = (await accountRepository.findActiveByUserId(userId)).filter(
    (account) => account.type === 'credit_card'
  );
  const cardIds = cards.map((card) => card.id);
  const today = spMidnight(new Date());
  const [totals, payments, openPeriods, openBillRows, installments] = await Promise.all([
    transactionRepository.sumCardBillByAccountAndCategory(userId, period.id, cardIds),
    cardBillPaymentRepository.findByAccountIds(userId, cardIds),
    transactionRepository.sumCardBillByPeriod(userId, cardIds, today),
    cardOpenBillRepository.findByUserId(userId),
    projectedInstallments(userId, cards),
  ]);
  const informed = toInformedBills(openBillRows, cardIds);
  const known = [...toPeriodBills(openPeriods, cards), ...installments];
  const { bills: allBills } = applyInformedBills(known, [], informed);
  const isPaid = (accountId: string, dueDate: Date) =>
    payments.some(
      (row) => row.accountId === accountId && row.dueDate.getTime() === dueDate.getTime()
    );

  // Limite usado = faturas que ainda vão vencer (hoje ou depois) e não estão pagas, incluindo
  // parcelas futuras. Fatura vencida fica de fora: sem marcação, o histórico contaria tudo.
  const limitUsed = (cardId: string) =>
    sumAmounts(
      allBills.filter(
        ({ accountId, due }) =>
          accountId === cardId && due.getTime() >= today.getTime() && !isPaid(cardId, due)
      )
    );
  const start = new Date(period.startDate);
  const end = new Date(period.endDate);

  const limitOf = (total: number, used: number) => ({ total, used, available: total - used });

  const bills = cards
    .map((card) => {
      const dueDate = dueDateInPeriod(card.dueDay!, start, end);
      const isThisBill = ({ accountId, due }: BillAmount) =>
        accountId === card.id && due.getTime() === dueDate?.getTime();
      const amounts = toCardBillAmounts(
        totals.filter((row) => row.accountId === card.id),
        installments.filter(isThisBill),
        informed.find(isThisBill)
      );
      const payment = dueDate
        ? payments.find(
            (row) => row.accountId === card.id && row.dueDate.getTime() === dueDate.getTime()
          )
        : undefined;
      return {
        accountId: card.id,
        name: card.name,
        closingDay: card.closingDay!,
        dueDay: card.dueDay!,
        dueDate,
        payment: payment ? { paidAt: payment.paidAt, source: payment.source } : null,
        limit: card.creditLimit ? limitOf(card.creditLimit, limitUsed(card.id)) : null,
        ...amounts,
      };
    })
    .sort((a, b) => b.total - a.total);

  return {
    periodId: period.id,
    total: toMoney(bills.reduce((sum, bill) => sum + bill.total, 0)),
    bills,
  };
};
