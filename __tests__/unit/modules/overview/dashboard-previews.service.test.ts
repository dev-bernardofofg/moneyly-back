/**
 * Testes unitários para getDashboardPreviewsService (F5).
 * findAllByUserId mockado; heurísticas F3/F4 reais.
 */
import { spMidnight } from '@core/helpers/dates';
import { financialPeriodService } from '@modules/financial-period/financial-period.service';
import { getDashboardPreviewsUseCase } from '@modules/overview/use-cases/get-dashboard-previews.use-case';
import { recurringTransactionRepository } from '@modules/recurring-transaction/repositories/recurring-transaction.repository';
import { transactionRepository } from '@modules/transaction/repositories/transaction.repository';

jest.mock('@modules/recurring-transaction/repositories/recurring-transaction.repository');
jest.mock('@modules/transaction/repositories/transaction.repository');
jest.mock('@modules/financial-period/financial-period.service');

const txRepo = transactionRepository as jest.Mocked<typeof transactionRepository>;
const recurringRepo = recurringTransactionRepository as jest.Mocked<
  typeof recurringTransactionRepository
>;

const USER = 'user-123';

const expense = (amount: string, date: Date, title = 'Spotify') => ({
  id: 't' + Math.random(),
  type: 'expense',
  title,
  amount,
  description: null,
  date,
  periodId: null,
  recurringTransactionId: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  category: { id: 'c1', name: 'Streaming' },
});

beforeEach(() => {
  jest.clearAllMocks();
  recurringRepo.findByUserId.mockResolvedValue([]);
  jest.mocked(financialPeriodService.getRecentPeriods).mockResolvedValue([
    { startDate: spMidnight('2026-03-01'), endDate: spMidnight('2026-04-01') },
    { startDate: spMidnight('2026-02-01'), endDate: spMidnight('2026-03-01') },
    { startDate: spMidnight('2026-01-01'), endDate: spMidnight('2026-02-01') },
  ]);
});

describe('getDashboardPreviewsService', () => {
  it('no transactions → nulls and stable signal', async () => {
    txRepo.findAllByUserId.mockResolvedValue([] as never);

    const r = await getDashboardPreviewsUseCase(USER);

    expect(r.subscriptions).toEqual({
      count: 0,
      topMonthlyCost: null,
      topTitle: null,
    });
    expect(r.comparison.signal).toBe('stable');
    expect(r.comparison.deltaPct).toBeNull();
    expect(r.comparison.topHighlight).toBeNull();
  });

  it('detects recurring subscription (top summary)', async () => {
    txRepo.findAllByUserId.mockResolvedValue([
      expense('19.90', new Date('2026-01-10')),
      expense('19.90', new Date('2026-02-10')),
      expense('19.90', new Date('2026-03-10')),
    ] as never);

    const r = await getDashboardPreviewsUseCase(USER);

    expect(r.subscriptions.count).toBeGreaterThanOrEqual(1);
    expect(r.subscriptions.topTitle).toBe('Spotify');
    expect(typeof r.subscriptions.topMonthlyCost).toBe('number');
    expect(['up', 'down', 'stable']).toContain(r.comparison.signal);
  });
});
