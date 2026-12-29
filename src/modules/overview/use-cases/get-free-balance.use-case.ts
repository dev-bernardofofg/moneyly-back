import { sumAmounts } from '@core/helpers/amount';
import { spMidnight, spMidnightPlusDays, spParts } from '@core/helpers/dates';
import {
  applyInformedBills,
  billingDateFor,
  cardBillPaymentRepository,
  cardOpenBillRepository,
  oldestInformedAt,
  summarizeInformedBills,
  toInformedBills,
} from '@modules/account';
import type { BillAmount } from '@modules/account';
import { listAccountsUseCase } from '@modules/account-management';
import {
  findSalary,
  getOccurrenceKey,
  materializedOccurrenceKeys,
  recurringTransactionRepository,
  SALARY_MATCH_DAYS,
  unpaidOccurrences,
} from '@modules/recurring-transaction';
import { projectedInstallments, transactionRepository } from '@modules/transaction';
import { requireUser } from '@modules/user';
import { carryCreditToNextBill, toDueBills } from '../helpers/card-bills';
import { calculateFreeBalance, getFreeBalanceConfidence } from '../helpers/free-balance';
import { checkingCoverage, isStillDue, predictedAfter } from '../helpers/free-balance-dates';
import { buildFreeBalanceEvents } from '../helpers/free-balance-events';
import { getNextPayment, getWindow } from '../helpers/free-balance-window';
import type { FreeBalance, ICountedEntry } from '../overview.types';
import { findPreviousBalance } from './find-previous-balance.use-case';

export const getFreeBalanceUseCase = async (userId: string): Promise<FreeBalance> => {
  await requireUser(userId);

  const today = spMidnight(new Date());
  const [accounts, recurrences, openBillRows] = await Promise.all([
    listAccountsUseCase(userId),
    recurringTransactionRepository.findByUserId(userId),
    cardOpenBillRepository.findByUserId(userId),
  ]);
  const cards = accounts.filter((account) => account.type === 'credit_card');
  const cardIds = cards.map((card) => card.id);
  const informed = toInformedBills(openBillRows, cardIds);

  const checking = accounts.filter((account) => account.type === 'checking');
  const coverage = checkingCoverage(checking, today);
  // Fatura vencida depois da cobertura ainda está em aberto.
  const dueFrom = coverage.getTime() < today.getTime() ? coverage : today;

  const [dueTotals, payments, installments] = await Promise.all([
    transactionRepository.sumCardBillByDue(userId, cardIds, dueFrom),
    cardBillPaymentRepository.findByAccountIds(userId, cardIds),
    projectedInstallments(userId, cards),
  ]);

  const isPaid = (accountId: string, due: Date) =>
    payments.some((row) => row.accountId === accountId && row.dueDate.getTime() === due.getTime());
  const isPending = ({ accountId, due }: BillAmount) =>
    isStillDue(due, today, coverage) && !isPaid(accountId, due);
  // Informe de fatura já resolvida não muda o total e faria a busca recuar para sempre.
  const informedFloor = oldestInformedAt(informed.filter(isPending));

  // Ocorrência já paga por um lançamento ligado não é futura, e ele pode ter caído até
  // SALARY_MATCH_DAYS antes dela. A previsão começa na cobertura de cada conta, ou antes dela no
  // cartão com informe: a busca recua a partir daí, não de hoje.
  const earliest = Math.min(
    today.getTime(),
    ...accounts.map((account) => predictedAfter(account, today).getTime()),
    ...Array.from(informedFloor.values(), (date) => date.getTime())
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

  const accountById = new Map(accounts.map((account) => [account.id, account]));
  const defaultAccount = accounts.find((account) => account.isDefault);

  // Lista única do que entra direto no saldo: os totais e os eventos saem dela.
  const counted = recurrences.flatMap((rec): ICountedEntry[] => {
    const account = (rec.accountId && accountById.get(rec.accountId)) || defaultAccount;
    // Despesa no cartão entra pela fatura.
    if (rec.type === 'expense' && account?.type === 'credit_card') return [];

    let accountId: string | null = null;
    if (account) accountId = account.id;

    return unpaidOccurrences(rec, predictedAfter(account, today), windowEnd, paidOccurrences).map(
      (date) => ({
        type: rec.type,
        amount: rec.amount,
        date,
        name: rec.title,
        accountId,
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
    return unpaidOccurrences(rec, from, windowEnd, paidOccurrences).map((date) => ({
      accountId: account.id,
      due: billingDateFor(account, date),
      amount: rec.amount,
      date,
      covered,
    }));
  });
  const otherIncome = sumAmounts(counted.filter(({ type }) => type === 'income'));
  const recurringExpense = sumAmounts(counted.filter(({ type }) => type === 'expense'));

  // Parcela prevista é valor conhecido: entra antes do informado, para não somar por cima.
  const imported = carryCreditToNextBill([...toDueBills(dueTotals), ...installments]);

  const { bills, informedUsed } = applyInformedBills(imported, onCard, informed);
  const openBills = bills.filter(isPending);
  const isInWindow = ({ due }: BillAmount) => due.getTime() < windowEnd.getTime();
  const billsInWindow = openBills.filter(isInWindow);
  const cardBills = sumAmounts(billsInWindow);
  const cardNames = new Map(cards.map(({ id, name }) => [id, name]));
  const committedAfter = sumAmounts(openBills.filter((bill) => !isInWindow(bill)));

  const accountsBalance = checking.reduce((total, account) => {
    if (account.currentBalance == null) return total;
    return total + account.currentBalance;
  }, 0);

  const previous = await findPreviousBalance(userId, today);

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
    events: buildFreeBalanceEvents(counted, billsInWindow, cardNames),
    previous,
  };
};
