/**
 * Testes unitários para overview.service (reescrito contra a API atual).
 * Funções puras testadas direto; serviços que tocam DB com mocks.
 */
import { calculateStats } from '@modules/overview/helpers/overview-handlers';
import { getDashboardOverviewUseCase } from '@modules/overview/use-cases/get-dashboard-overview.use-case';
import { getPeriodTransactionsUseCase } from '@modules/overview/use-cases/get-period-transactions.use-case';
import { financialPeriodRepository } from '@modules/financial-period/repositories/financial-period.repository';
import { financialPeriodService } from '@modules/financial-period/financial-period.service';
import { transactionRepository } from '@modules/transaction/repositories/transaction.repository';
import { spMidnight } from '@core/helpers/dates';

jest.mock('@modules/financial-period/repositories/financial-period.repository');
jest.mock('@modules/financial-period/financial-period.service');
jest.mock('@modules/transaction/repositories/transaction.repository');
jest.mock('@modules/account/repositories/account.repository', () => ({
  accountRepository: { findAllByUserId: jest.fn().mockResolvedValue([]) },
}));

const fpRepo = financialPeriodRepository as jest.Mocked<typeof financialPeriodRepository>;
const txRepo = transactionRepository as jest.Mocked<typeof transactionRepository>;

const USER = 'user-123';

const tx = (type: 'income' | 'expense', amount: string, catId = 'c1') => ({
  id: 't' + Math.random(),
  type,
  title: 'x',
  amount,
  description: null,
  date: new Date(),
  periodId: null,
  recurringTransactionId: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  category: { id: catId, name: 'Cat' },
});

beforeEach(() => jest.clearAllMocks());

describe('calculateStats (pure via handlers)', () => {
  it('sums income/expense and computes balance/percentUsed', async () => {
    const r = calculateStats([tx('income', '1000'), tx('expense', '400')] as never, new Set());
    expect(r.totalIncome).toBe(1000);
    expect(r.totalExpense).toBe(400);
    // Só o que entrou de fato: sem renda fixa do perfil.
    expect(r.balance).toBe(1000 - 400);
    expect(r.percentUsed).toBe(40); // 400/1000*100
  });
});

describe('getDashboardOverviewService', () => {
  it('returns stats + chart + recentTransactions', async () => {
    const r = await getDashboardOverviewUseCase(USER, [
      tx('expense', '100', 'c1'),
      tx('income', '500', 'c2'),
    ] as never);

    expect(r).toHaveProperty('stats');
    expect(r).toHaveProperty('chart');
    expect(r).toHaveProperty('recentTransactions');
    expect(Array.isArray(r.recentTransactions)).toBe(true);
    expect(r.chart).toHaveProperty('data');
    expect(r.chart).toHaveProperty('categories');
  });
});

describe('getTransactionsByUserId', () => {
  it('existing periodId → fetch by period', async () => {
    fpRepo.findAllByUserWithTransactionCount.mockResolvedValue([
      {
        id: 'sel',
        startDate: new Date('2026-01-01'),
        endDate: new Date('2026-01-31'),
        transactionCount: 2,
        isActive: true,
      },
    ] as never);
    const txs = [tx('expense', '100')];
    txRepo.findByPeriodId.mockResolvedValue(txs as never);

    const r = await getPeriodTransactionsUseCase(USER, 'sel');

    expect(txRepo.findByPeriodId).toHaveBeenCalledWith(USER, 'sel');
    expect(r.transactions).toEqual(txs);
    expect(r.selectedPeriod?.id).toBe('sel');
  });

  // Mudar os dias desativa os períodos; sem lançamento, a listagem não os traz.
  const inactive = {
    id: 'cur',
    startDate: spMidnight('2026-12-05'),
    endDate: spMidnight('2027-01-05'),
    isActive: false,
  };

  it('selects an inactive period without transactions by id', async () => {
    fpRepo.findAllByUserWithTransactionCount.mockResolvedValue([] as never);
    fpRepo.findById.mockResolvedValue(inactive as never);
    txRepo.findByPeriodId.mockResolvedValue([] as never);

    const r = await getPeriodTransactionsUseCase(USER, 'cur');

    expect(fpRepo.findById).toHaveBeenCalledWith('cur', USER);
    expect(r.selectedPeriod).toMatchObject({ id: 'cur', transactionCount: 0 });
    expect(r.availablePeriods.map(({ id }) => id)).toEqual(['cur']);
  });

  it('selects the open period when no period is asked, even when inactive and empty', async () => {
    fpRepo.findAllByUserWithTransactionCount.mockResolvedValue([] as never);
    jest
      .mocked(financialPeriodService.ensureCurrentPeriodExists)
      .mockResolvedValue({ ...inactive, expectedEnd: inactive.endDate } as never);
    txRepo.findByPeriodId.mockResolvedValue([] as never);

    const r = await getPeriodTransactionsUseCase(USER);

    expect(r.selectedPeriod?.id).toBe('cur');
    expect(r.availablePeriods.map(({ id }) => id)).toEqual(['cur']);
    expect(txRepo.findByPeriodId).toHaveBeenCalledWith(USER, 'cur');
  });

  it('nonexistent periodId → empty transactions', async () => {
    fpRepo.findAllByUserWithTransactionCount.mockResolvedValue([] as never);
    fpRepo.findById.mockResolvedValue(undefined);

    const r = await getPeriodTransactionsUseCase(USER, 'nope');

    expect(r.transactions).toEqual([]);
    expect(r.selectedPeriod).toBeUndefined();
  });
});
