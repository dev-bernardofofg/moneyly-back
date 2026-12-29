/**
 * Aceite: saídas do período = saídas das contas + total das faturas que fecham nele, e os itens
 * da lista mais o sem lançamento somam o total exibido.
 */
import { spMidnight } from '@core/helpers/dates';
import { accountRepository } from '@modules/account/repositories/account.repository';
import { cardBillPaymentRepository } from '@modules/account/repositories/card-bill-payment.repository';
import { cardOpenBillRepository } from '@modules/account/repositories/card-open-bill.repository';
import { financialPeriodService } from '@modules/financial-period';
import { financialPeriodRepository } from '@modules/financial-period/repositories/financial-period.repository';
import { getCardBillsUseCase } from '@modules/overview/use-cases/get-card-bills.use-case';
import { getDashboardOverviewUseCase } from '@modules/overview/use-cases/get-dashboard-overview.use-case';
import { getFinancialInsightsUseCase } from '@modules/overview/use-cases/get-financial-insights.use-case';
import { flowTotals } from '@modules/transaction/helpers/flow-totals';
import { getPeriodProjectionUseCase } from '@modules/period-projection/use-cases/get-period-projection.use-case';
import { transactionRepository } from '@modules/transaction/repositories/transaction.repository';
import { getTransactionListUseCase } from '@modules/transaction/use-cases/get-transaction-list.use-case';
import { projectedInstallments } from '@modules/transaction/use-cases/projected-installments.use-case';

jest.mock('@modules/account/repositories/account.repository');
jest.mock('@modules/account/repositories/card-bill-payment.repository');
jest.mock('@modules/account/repositories/card-open-bill.repository');
jest.mock('@modules/financial-period');
jest.mock('@modules/financial-period/repositories/financial-period.repository');
jest.mock('@modules/period-projection/use-cases/get-period-projection.use-case');
jest.mock('@modules/transaction/repositories/transaction.repository');
jest.mock('@modules/transaction/use-cases/bill-total.use-case');
jest.mock('@modules/transaction/use-cases/projected-installments.use-case');

// Período 05/12 a 05/01, já encerrado. Cartão "a" fecha 25 e vence 5; "b" fecha 26 e vence 3.
const december = {
  id: 'dec',
  startDate: spMidnight('2026-12-05'),
  endDate: spMidnight('2027-01-05'),
};
const dueA = spMidnight('2027-01-05');
const dueB = spMidnight('2027-01-03');
const accounts = [
  { id: 'chk', type: 'checking', name: 'Conta' },
  { id: 'a', type: 'credit_card', name: 'A', closingDay: 25, dueDay: 5, creditLimit: null },
  { id: 'b', type: 'credit_card', name: 'B', closingDay: 26, dueDay: 3, creditLimit: null },
];
const row = (accountId: string, type: string, amount: number, categoryId: string) => ({
  id: `${accountId}-${type}-${amount}`,
  accountId,
  type,
  amount,
  title: 'x',
  description: null,
  date: spMidnight('2026-12-10'),
  periodId: 'dec',
  category: { id: categoryId, name: categoryId },
});
// Conta: 785,93 de saída. Cartão a: 1.000 de compra e 100 de estorno na fatura de 05/01.
const periodRows = [
  row('chk', 'income', 500000, 'sal'),
  row('chk', 'expense', 78593, 'mercado'),
  row('a', 'expense', 100000, 'k'),
  row('a', 'income', 10000, 'k'),
];
const accountExpense = 78593;

beforeEach(() => {
  jest.useFakeTimers({ now: spMidnight('2027-02-10') });
  jest.resetAllMocks();
  jest.mocked(accountRepository.findActiveByUserId).mockResolvedValue(accounts as never);
  jest.mocked(accountRepository.findAllByUserId).mockResolvedValue(accounts as never);
  jest.mocked(cardBillPaymentRepository.findByAccountIds).mockResolvedValue([]);
  // a: informado 900 abaixo do conhecido (900 lançado + parcela de 200). b: só informado.
  jest.mocked(cardOpenBillRepository.findByUserId).mockResolvedValue([
    {
      accountId: 'a',
      dueDate: dueA,
      amount: 90000,
      carriedAmount: 0,
      informedAt: spMidnight('2026-12-20'),
    },
    {
      accountId: 'b',
      dueDate: dueB,
      amount: 233637,
      carriedAmount: 0,
      informedAt: spMidnight('2026-12-13'),
    },
  ] as never);
  jest
    .mocked(projectedInstallments)
    .mockResolvedValue([
      { accountId: 'a', due: dueA, amount: 20000, categoryId: 'k', categoryName: 'k' },
    ] as never);
  jest.mocked(financialPeriodService.ensureCurrentPeriodExists).mockResolvedValue({
    id: 'feb',
    startDate: spMidnight('2027-02-05'),
    endDate: spMidnight('2027-03-05'),
  } as never);
  jest.mocked(financialPeriodService.getPeriodById).mockResolvedValue(december as never);
  jest
    .mocked(getPeriodProjectionUseCase)
    .mockResolvedValue({ projected: { recurringExpense: 0 } } as never);
  jest
    .mocked(financialPeriodRepository.findAllByUserWithTransactionCount)
    .mockResolvedValue([{ ...december, transactionCount: 4 }] as never);

  jest.mocked(transactionRepository.findByPeriodId).mockResolvedValue(periodRows as never);
  jest.mocked(transactionRepository.findByUserId).mockResolvedValue(periodRows as never);
  jest.mocked(transactionRepository.sumFlowsInPeriodByCuts).mockResolvedValue([]);
  jest.mocked(transactionRepository.findFirstCheckingExpenseDate).mockResolvedValue(null);
  jest.mocked(transactionRepository.findUsedAccounts).mockResolvedValue([]);
  jest
    .mocked(transactionRepository.sumCardBillByDue)
    .mockResolvedValue([{ accountId: 'a', due: dueA, total: 90000 }]);
  jest
    .mocked(transactionRepository.sumCardBillByAccountAndCategory)
    .mockImplementation(async (_userId, due, [accountId]) => {
      if (accountId === 'a' && due.getTime() === dueA.getTime())
        return [{ accountId: 'a', categoryId: 'k', categoryName: 'k', total: 90000 }];
      return [];
    });
  jest.mocked(transactionRepository.sumByPeriodAndCategory).mockResolvedValue([
    {
      periodId: 'dec',
      type: 'income',
      accountType: 'checking',
      categoryId: 'sal',
      categoryName: 'sal',
      count: 1,
      total: 500000,
    },
    {
      periodId: 'dec',
      type: 'expense',
      accountType: 'checking',
      categoryId: 'mercado',
      categoryName: 'mercado',
      count: 1,
      total: 78593,
    },
    {
      periodId: 'dec',
      type: 'expense',
      accountType: 'credit_card',
      categoryId: 'k',
      categoryName: 'k',
      count: 1,
      total: 100000,
    },
    {
      periodId: 'dec',
      type: 'income',
      accountType: 'credit_card',
      categoryId: 'k',
      categoryName: 'k',
      count: 1,
      total: 10000,
    },
  ]);
});

afterEach(() => jest.useRealTimers());

describe('card part of the period spending', () => {
  it('equals the account spending plus the bills that close in the period', async () => {
    const bills = await getCardBillsUseCase('u', 'dec');
    // a: max(900 + 200, 900) = 1.100; b: 2.336,37 informado.
    expect(bills.mode).toBe('period');
    expect(bills.total).toBe(110000 + 233637);
    const expected = accountExpense + bills.total;

    const dashboard = await getDashboardOverviewUseCase('u', periodRows as never, december);
    expect(dashboard.stats.totalExpense).toBe(expected);

    const insights = await getFinancialInsightsUseCase('u', 'dec');
    expect(insights.spending.expense).toBe(expected);
    expect(insights.history[0]!.expense).toBe(expected);

    const list = await getTransactionListUseCase('u', { periodId: 'dec' });
    expect(list.totalExpense).toBe(expected);
    expect(list.cardUnposted).toBe(20000 + 233637);
    // Itens da lista mais a linha de previsto e informado somam o total exibido.
    const items = flowTotals(list.transactions, new Set(['a', 'b']));
    expect(items.expense + list.cardUnposted).toBe(list.totalExpense);
  });

  it('keeps in the history a past period whose bill was only informed', async () => {
    const november = {
      id: 'nov',
      startDate: spMidnight('2026-11-05'),
      endDate: spMidnight('2026-12-05'),
      transactionCount: 0,
      isActive: false,
    };
    jest
      .mocked(financialPeriodRepository.findAllByUserWithTransactionCount)
      .mockResolvedValue([{ ...december, transactionCount: 4 }, november] as never);
    jest.mocked(cardOpenBillRepository.findByUserId).mockResolvedValue([
      {
        accountId: 'a',
        dueDate: spMidnight('2026-12-05'),
        amount: 50000,
        carriedAmount: 0,
        informedAt: spMidnight('2026-11-20'),
      },
    ] as never);
    jest.mocked(projectedInstallments).mockResolvedValue([]);

    const insights = await getFinancialInsightsUseCase('u', 'dec');

    expect(insights.history.map(({ periodId, expense }) => [periodId, expense])).toEqual([
      ['nov', 50000],
      ['dec', accountExpense + 90000],
      // O atual entra na janela mesmo sem movimento.
      ['feb', 0],
    ]);
    expect(insights.spending.averageExpense).toBe(50000);
    // Período inativo e sem lançamento também pode ter fatura.
    expect(financialPeriodRepository.findAllByUserWithTransactionCount).toHaveBeenCalledWith(
      'u',
      true
    );
    // Uma leitura das faturas para todos os períodos.
    expect(transactionRepository.sumCardBillByDue).toHaveBeenCalledTimes(1);
  });

  it('puts the categories of the unposted part in the chart and insights', async () => {
    const dashboard = await getDashboardOverviewUseCase('u', periodRows as never, december);
    const insights = await getFinancialInsightsUseCase('u', 'dec');

    expect(dashboard.chart.data).toEqual(
      expect.arrayContaining([
        { name: 'k', income: 0, expense: 110000 },
        { name: 'Não detalhado', income: 0, expense: 233637 },
      ])
    );
    expect(insights.categories.map(({ categoryId, amount }) => [categoryId, amount])).toEqual(
      expect.arrayContaining([
        ['k', 110000],
        ['card-unposted', 233637],
      ])
    );
  });
});
