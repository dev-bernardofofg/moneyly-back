import { sumAmounts } from '@core/helpers/amount';
import { spMidnight, spMidnightOf, spParts } from '@core/helpers/dates';
import { NotFoundError } from '@core/errors';
import type { Account, FinancialPeriod } from '@infra/db/schema.types';
import { duesClosingIn, nextDueDate } from '@modules/account/helpers/billing-date';
import { accountRepository } from '@modules/account/repositories/account.repository';
import { cardBillPaymentRepository } from '@modules/account/repositories/card-bill-payment.repository';
import { cardOpenBillRepository } from '@modules/account/repositories/card-open-bill.repository';
import { financialPeriodService } from '@modules/financial-period';
import type { AccountCategoryTotal } from '@modules/transaction/repositories/ITransactionRepository';
import { transactionRepository } from '@modules/transaction/repositories/transaction.repository';
import { billTotal } from '@modules/transaction/use-cases/bill-total.use-case';
import { projectedInstallments } from '@modules/transaction/use-cases/projected-installments.use-case';
import { toCardBillAmounts, toDueBills } from '../helpers/card-bills';
import { checkingCoverage } from '../helpers/free-balance-dates';
import { toMoney } from '../helpers/free-balance';
import { applyInformedBills, toInformedBills } from '../helpers/informed-bills';
import { openBillCandidates, pickOpenBill, previousDueOf } from '../helpers/open-bill';
import type { BillAmount, CardBillsMode, LastPaidBill } from '../overview.types';

/**
 * Faturas por cartão e categoria. No período atual, a que falta pagar em cada cartão (modo
 * `open`); nos demais, uma linha por fatura que fecha no período (modo `period`): período longo
 * pode ter duas do mesmo cartão, e curto, nenhuma. As compras da fatura mais as
 * parcelas previstas são o que se conhece dela; o valor informado pelo usuário vale quando for
 * maior.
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
  const [payments, dueTotals, openBillRows, installments] = await Promise.all([
    cardBillPaymentRepository.findByAccountIds(userId, cardIds),
    transactionRepository.sumCardBillByDue(userId, cardIds, knownFrom),
    cardOpenBillRepository.findByUserId(userId),
    projectedInstallments(userId, cards),
  ]);
  const informed = toInformedBills(openBillRows, cardIds);
  const known = [...toDueBills(dueTotals), ...installments];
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
  const shownPeriod = { startDate: start, endDate: end };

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

  // No aberto, a fatura devida; fora dele, as que fecham no período, onde as compras delas contam.
  const duesOf = (card: Account): (Date | null)[] => {
    if (mode === 'period') {
      const dues = duesClosingIn(card, shownPeriod);
      if (dues.length === 0) return [null];
      return dues;
    }
    if (!card.dueDay) return [null];
    // Começa na fatura anterior ao primeiro vencimento do período: sem pagamento e com valor, ainda
    // é a devida.
    const firstDue = previousDueOf(card, nextDueDate(card.dueDay, start));
    return [
      pickOpenBill(openBillCandidates(card, firstDue, allBills, payments), today, coverage).due,
    ];
  };

  const billOf = async (card: Account, dueDate: Date | null) => {
    const isThisBill = ({ accountId, due }: BillAmount) =>
      accountId === card.id && due.getTime() === dueDate?.getTime();

    let rows: AccountCategoryTotal[] = [];
    if (dueDate) {
      rows = await transactionRepository.sumCardBillByAccountAndCategory(userId, dueDate, [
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

  const bills = (
    await Promise.all(cards.flatMap((card) => duesOf(card).map((due) => billOf(card, due))))
  ).sort((a, b) => b.total - a.total);

  return {
    periodId: period.id,
    mode,
    total: toMoney(bills.reduce((sum, bill) => sum + bill.total, 0)),
    bills,
  };
};
