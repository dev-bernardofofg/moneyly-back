import { sumAmounts } from '@core/helpers/amount';
import { spMidnight, spMidnightPlusDays, spParts } from '@core/helpers/dates';
import { billingDateFor } from '@modules/account/helpers/billing-date';
import { cardBillPaymentRepository } from '@modules/account/repositories/card-bill-payment.repository';
import { cardOpenBillRepository } from '@modules/account/repositories/card-open-bill.repository';
import { listAccountsUseCase } from '@modules/account-management/use-cases/account.use-cases';
import { findSalary, occurrencesBetween } from '@modules/recurring-transaction/helpers/occurrences';
import { SALARY_MATCH_DAYS } from '@modules/recurring-transaction/recurring-transaction.constants';
import { recurringTransactionRepository } from '@modules/recurring-transaction/repositories/recurring-transaction.repository';
import { transactionRepository } from '@modules/transaction/repositories/transaction.repository';
import { projectedInstallments } from '@modules/transaction/use-cases/projected-installments.use-case';
import { requireUser } from '@modules/user';
import { toPeriodBills } from '../helpers/card-bills';
import { calculateFreeBalance, getFreeBalanceConfidence } from '../helpers/free-balance';
import {
  getOccurrenceKey,
  materializedOccurrenceKeys,
  unpaidOccurrences,
} from '../helpers/occurrence-key';
import { checkingCoverage, predictedAfter } from '../helpers/free-balance-dates';
import { getNextPayment, getWindow } from '../helpers/free-balance-window';
import {
  applyInformedBills,
  oldestInformedAt,
  summarizeInformedBills,
  toInformedBills,
} from '../helpers/informed-bills';
import type { BillAmount, FreeBalance } from '../overview.types';

export const getFreeBalanceUseCase = async (userId: string): Promise<FreeBalance> => {
  await requireUser(userId);

  const today = spMidnight(new Date());
  // Entrada ligada paga até SALARY_MATCH_DAYS antes da ocorrência: quem já caiu não é futuro.
  const [accounts, recurrences, openBillRows] = await Promise.all([
    listAccountsUseCase(userId),
    recurringTransactionRepository.findByUserId(userId),
    cardOpenBillRepository.findByUserId(userId),
  ]);
  // Previsão começa na cobertura de cada conta: o Pix pode ter caído antes dela, não só de hoje.
  const earliest = Math.min(
    today.getTime(),
    ...accounts.map((account) => predictedAfter(account, today).getTime())
  );
  const { year, month, day } = spParts(new Date(earliest));
  const linked = await transactionRepository.findLinkedSince(
    userId,
    spMidnightPlusDays(year, month, day, -SALARY_MATCH_DAYS)
  );

  // Salário já pago por uma entrada ligada está no saldo: a janela segue para a próxima ocorrência.
  const paidOccurrences = materializedOccurrenceKeys(linked, recurrences);
  const salary = findSalary(recurrences, today, ({ id }, date) =>
    paidOccurrences.has(getOccurrenceKey(id, date))
  );
  const { until, end: windowEnd } = await getWindow(userId, salary?.date);

  const checking = accounts.filter((account) => account.type === 'checking');
  const cards = accounts.filter((account) => account.type === 'credit_card');
  const cardIds = cards.map((card) => card.id);
  const accountById = new Map(accounts.map((account) => [account.id, account]));
  const defaultAccount = accounts.find((account) => account.isDefault);

  const informed = toInformedBills(openBillRows, cardIds);
  const informedFloor = oldestInformedAt(informed);

  const predicted = recurrences.flatMap((rec) => {
    const account = (rec.accountId && accountById.get(rec.accountId)) || defaultAccount;

    return unpaidOccurrences(rec, predictedAfter(account, today), windowEnd, paidOccurrences).map(
      (date) => ({
        type: rec.type,
        amount: rec.amount,
        date,
        account,
      })
    );
  });

  // Cartão com informe conta a cobrança desde o dia do informe, mesmo antes da cobertura do cartão.
  const onCard = recurrences.flatMap((rec) => {
    const account = (rec.accountId && accountById.get(rec.accountId)) || defaultAccount;
    if (rec.type !== 'expense' || account?.type !== 'credit_card') return [];

    const covered = predictedAfter(account, today);
    let from = covered;
    const floor = informedFloor.get(account.id);
    if (floor && floor.getTime() < covered.getTime()) from = floor;
    return occurrencesBetween(rec, from, windowEnd).map((date) => ({
      accountId: account.id,
      due: billingDateFor(account, date),
      amount: rec.amount,
      date,
      covered,
    }));
  });
  const otherIncome = sumAmounts(predicted.filter(({ type }) => type === 'income'));
  const recurringExpense = sumAmounts(
    predicted.filter(({ type, account }) => type === 'expense' && account?.type !== 'credit_card')
  );

  const coverage = checkingCoverage(checking, today);
  // Fatura vencida depois da cobertura pode ser de período já encerrado.
  const periodsEndingFrom = coverage.getTime() < today.getTime() ? coverage : today;

  const [openPeriods, payments, installments] = await Promise.all([
    transactionRepository.sumCardBillByPeriod(userId, cardIds, periodsEndingFrom),
    cardBillPaymentRepository.findByAccountIds(userId, cardIds),
    projectedInstallments(userId, cards),
  ]);

  // Parcela prevista é valor conhecido: entra antes do informado, para não somar por cima.
  const imported = [...toPeriodBills(openPeriods, cards), ...installments];

  const isPaid = (accountId: string, due: Date) =>
    payments.some((row) => row.accountId === accountId && row.dueDate.getTime() === due.getTime());

  // Vencida conta até o extrato alcançar o vencimento: antes disso o dinheiro ainda está no saldo.
  // Depois fica fora, porque o histórico pode não ter marcação de pagamento.
  const isOpen = (due: Date) =>
    due.getTime() >= today.getTime() || due.getTime() > coverage.getTime();
  const isPending = ({ accountId, due }: BillAmount) => isOpen(due) && !isPaid(accountId, due);
  const { bills, informedUsed } = applyInformedBills(imported, onCard, informed);
  const openBills = bills.filter(isPending);
  const isInWindow = ({ due }: BillAmount) => due.getTime() < windowEnd.getTime();
  const cardBills = sumAmounts(openBills.filter(isInWindow));
  const committedAfter = sumAmounts(openBills.filter((bill) => !isInWindow(bill)));

  const accountsBalance = checking.reduce((total, account) => {
    if (account.currentBalance == null) return total;
    return total + account.currentBalance;
  }, 0);

  return {
    total: calculateFreeBalance({ accountsBalance, otherIncome, recurringExpense, cardBills }),
    until: until.toISOString(),
    confidence: getFreeBalanceConfidence({
      accounts: [
        ...checking.map(({ freshness, currentBalance }) => ({
          freshness,
          hasOpeningBalance: currentBalance !== null,
        })),
        ...cards.map(({ freshness }) => ({ freshness, hasOpeningBalance: true })),
      ],
      hasSalary: salary !== null,
    }),
    components: { accountsBalance, otherIncome, recurringExpense, cardBills },
    nextPayment: salary ? await getNextPayment(userId, salary) : null,
    committedAfter,
    informedBills: summarizeInformedBills(informedUsed.filter(isPending).filter(isInWindow)),
  };
};
