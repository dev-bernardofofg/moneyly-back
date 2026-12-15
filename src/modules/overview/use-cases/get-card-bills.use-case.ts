import { sumAmounts } from '@core/helpers/amount';
import { spMidnight, spMidnightOf, spParts } from '@core/helpers/dates';
import { NotFoundError } from '@core/errors';
import type { Account, FinancialPeriod } from '@infra/db/schema.types';
import { dueDateInPeriod } from '@modules/account/helpers/billing-date';
import { accountRepository } from '@modules/account/repositories/account.repository';
import { cardBillPaymentRepository } from '@modules/account/repositories/card-bill-payment.repository';
import { cardOpenBillRepository } from '@modules/account/repositories/card-open-bill.repository';
import { financialPeriodService } from '@modules/financial-period';
import { transactionRepository } from '@modules/transaction/repositories/transaction.repository';
import { billTotal } from '@modules/transaction/use-cases/bill-total.use-case';
import { projectedInstallments } from '@modules/transaction/use-cases/projected-installments.use-case';
import { toCardBillAmounts, toPeriodBills } from '../helpers/card-bills';
import { checkingCoverage } from '../helpers/free-balance-dates';
import { toMoney } from '../helpers/free-balance';
import { applyInformedBills, toInformedBills } from '../helpers/informed-bills';
import { openBillCandidates, pickOpenBill, previousDueOf } from '../helpers/open-bill';
import type { BillAmount, CardBillsMode, LastPaidBill } from '../overview.types';

/**
 * Faturas por cartão e categoria. No período atual, a que falta pagar em cada cartão (modo
 * `open`); nos demais, as que vencem no período (modo `period`). Compra no cartão já é gravada no
 * período do vencimento, então a soma das despesas desse período mais as parcelas previstas é o
 * que se conhece da fatura; o valor informado pelo usuário vale quando for maior.
 */
export const getCardBillsUseCase = async (userId: string, periodId?: string) => {
  const current = await financialPeriodService.ensureCurrentPeriodExists(userId);
  let period: FinancialPeriod | undefined = current;
  if (periodId) period = await financialPeriodService.getPeriodById(periodId, userId);
  if (!period) throw new NotFoundError('Período não encontrado');
  const mode: CardBillsMode = period.id === current.id ? 'open' : 'period';

  const accounts = await accountRepository.findActiveByUserId(userId);
  const cards = accounts.filter((account) => account.type === 'credit_card');
  const cardIds = cards.map((card) => card.id);
  const today = spMidnight(new Date());
  const coverage = checkingCoverage(
    accounts.filter((account) => account.type === 'checking'),
    today
  );
  // Um mês antes do período atual: a fatura anterior ainda pode estar sem pagar.
  const currentStart = spParts(current.startDate);
  const knownFrom = spMidnightOf(currentStart.year, currentStart.month - 1, currentStart.day);
  const [totals, payments, openPeriods, openBillRows, installments] = await Promise.all([
    transactionRepository.sumCardBillByAccountAndCategory(userId, period.id, cardIds),
    cardBillPaymentRepository.findByAccountIds(userId, cardIds),
    transactionRepository.sumCardBillByPeriod(userId, cardIds, knownFrom),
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

  const paymentOf = (cardId: string, due: Date) =>
    payments.find((row) => row.accountId === cardId && row.dueDate.getTime() === due.getTime());

  // Fatura anterior à mostrada, quando paga: é a que o usuário pode querer desmarcar.
  const lastPaidOf = async (card: Account, shownDue: Date): Promise<LastPaidBill | null> => {
    const previousDue = previousDueOf(card, shownDue);
    const payment = paymentOf(card.id, previousDue);
    if (!payment) return null;
    const total = await billTotal(userId, card, previousDue);
    return {
      dueDate: previousDue,
      total,
      payment: { paidAt: payment.paidAt, source: payment.source },
    };
  };

  const billOf = async (card: Account) => {
    const periodDue = dueDateInPeriod(card.dueDay!, start, end);
    let dueDate = periodDue;
    if (mode === 'open' && periodDue) {
      // Começa na fatura anterior à do período: sem pagamento e com valor, ainda é a devida.
      const firstDue = previousDueOf(card, periodDue);
      dueDate = pickOpenBill(
        openBillCandidates(card, firstDue, allBills, payments),
        today,
        coverage
      ).due;
    }
    const isThisBill = ({ accountId, due }: BillAmount) =>
      accountId === card.id && due.getTime() === dueDate?.getTime();

    let rows = totals.filter((row) => row.accountId === card.id);
    // Fatura adiantada: as compras dela estão no período do próprio vencimento.
    if (dueDate && dueDate.getTime() !== periodDue?.getTime()) {
      const duePeriodId = await financialPeriodService.findOrCreatePeriodForDate(userId, dueDate);
      rows = await transactionRepository.sumCardBillByAccountAndCategory(userId, duePeriodId, [
        card.id,
      ]);
    }
    const amounts = toCardBillAmounts(
      rows,
      installments.filter(isThisBill),
      informed.find(isThisBill)
    );

    let payment: LastPaidBill['payment'] | null = null;
    let lastPaid: LastPaidBill | null = null;
    if (dueDate) {
      const paid = paymentOf(card.id, dueDate);
      if (paid) payment = { paidAt: paid.paidAt, source: paid.source };
      if (mode === 'open') lastPaid = await lastPaidOf(card, dueDate);
    }
    return {
      accountId: card.id,
      name: card.name,
      closingDay: card.closingDay!,
      dueDay: card.dueDay!,
      dueDate,
      payment,
      lastPaid,
      limit: card.creditLimit ? limitOf(card.creditLimit, limitUsed(card.id)) : null,
      ...amounts,
    };
  };

  const bills = (await Promise.all(cards.map(billOf))).sort((a, b) => b.total - a.total);

  return {
    periodId: period.id,
    mode,
    total: toMoney(bills.reduce((sum, bill) => sum + bill.total, 0)),
    bills,
  };
};
