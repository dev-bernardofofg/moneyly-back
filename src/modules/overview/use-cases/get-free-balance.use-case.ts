import { sumAmounts } from '@core/helpers/amount';
import { spMidnight, spMidnightPlusDays, spParts } from '@core/helpers/dates';
import {
  billingDateFor,
  cardBillPaymentRepository,
  cardOpenBillRepository,
} from '@modules/account';
import { listAccountsUseCase } from '@modules/account-management';
import {
  findSalary,
  occurrencesBetween,
  recurringTransactionRepository,
  SALARY_MATCH_DAYS,
} from '@modules/recurring-transaction';
import { projectedInstallments, transactionRepository } from '@modules/transaction';
import { requireUser } from '@modules/user';
import { carryCreditToNextBill, toDueBills } from '../helpers/card-bills';
import { calculateFreeBalance, getFreeBalanceConfidence } from '../helpers/free-balance';
import {
  getOccurrenceKey,
  materializedOccurrenceKeys,
  unpaidOccurrences,
} from '../helpers/occurrence-key';
import { checkingCoverage, predictedAfter } from '../helpers/free-balance-dates';
import { buildFreeBalanceEvents } from '../helpers/free-balance-events';
import { getNextPayment, getWindow } from '../helpers/free-balance-window';
import {
  applyInformedBills,
  oldestInformedAt,
  summarizeInformedBills,
  toInformedBills,
} from '../helpers/informed-bills';
import type { BillAmount, FreeBalance, ICountedEntry } from '../overview.types';
import { findPreviousBalance } from './find-previous-balance.use-case';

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
    return occurrencesBetween(rec, from, windowEnd).map((date) => ({
      accountId: account.id,
      due: billingDateFor(account, date),
      amount: rec.amount,
      date,
      covered,
    }));
  });
  const otherIncome = sumAmounts(counted.filter(({ type }) => type === 'income'));
  const recurringExpense = sumAmounts(counted.filter(({ type }) => type === 'expense'));

  const coverage = checkingCoverage(checking, today);
  // Fatura vencida depois da cobertura ainda está em aberto.
  const dueFrom = coverage.getTime() < today.getTime() ? coverage : today;

  const [dueTotals, payments, installments] = await Promise.all([
    transactionRepository.sumCardBillByDue(userId, cardIds, dueFrom),
    cardBillPaymentRepository.findByAccountIds(userId, cardIds),
    projectedInstallments(userId, cards),
  ]);

  // Parcela prevista é valor conhecido: entra antes do informado, para não somar por cima.
  const imported = carryCreditToNextBill([...toDueBills(dueTotals), ...installments]);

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
