/**
 * Testes unitários de getDashboardPreviewsUseCase (F5).
 * Transações e insights mockados; a comparação vem dos insights por periodId.
 */
import { getDashboardPreviewsUseCase } from '@modules/overview/use-cases/get-dashboard-previews.use-case';
import { getFinancialInsightsUseCase } from '@modules/overview/use-cases/get-financial-insights.use-case';
import { recurringTransactionRepository } from '@modules/recurring-transaction/repositories/recurring-transaction.repository';
import { transactionRepository } from '@modules/transaction/repositories/transaction.repository';

jest.mock('@modules/recurring-transaction/repositories/recurring-transaction.repository');
jest.mock('@modules/transaction/repositories/transaction.repository');
jest.mock('@modules/overview/use-cases/get-financial-insights.use-case');

const txRepo = transactionRepository as jest.Mocked<typeof transactionRepository>;
const recurringRepo = recurringTransactionRepository as jest.Mocked<
  typeof recurringTransactionRepository
>;
const insightsMock = getFinancialInsightsUseCase as jest.MockedFunction<
  typeof getFinancialInsightsUseCase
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

const insights = (spending: object, categories: object[] = []) =>
  ({ spending, categories }) as unknown as Awaited<ReturnType<typeof getFinancialInsightsUseCase>>;

beforeEach(() => {
  jest.clearAllMocks();
  recurringRepo.findByUserId.mockResolvedValue([]);
  insightsMock.mockResolvedValue(insights({ signal: 'stable', deltaPct: null }));
});

describe('getDashboardPreviewsUseCase', () => {
  it('asks the insights to skip the same point, which the preview does not show', async () => {
    txRepo.findAllByUserId.mockResolvedValue([] as never);

    await getDashboardPreviewsUseCase(USER);

    expect(insightsMock).toHaveBeenCalledWith(USER, undefined, { skipSamePoint: true });
  });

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
  });

  it('comparison mirrors the period insights, refunds and unposted bill included', async () => {
    txRepo.findAllByUserId.mockResolvedValue([] as never);
    insightsMock.mockResolvedValue(
      insights({ signal: 'down', deltaPct: -35.5 }, [
        {
          categoryId: 'c1',
          name: 'Compras',
          amount: 30000,
          averageAmount: 90000,
          deltaPct: -66.7,
          signal: 'down',
        },
      ])
    );

    const r = await getDashboardPreviewsUseCase(USER);

    expect(r.comparison).toEqual({
      signal: 'down',
      deltaPct: -35.5,
      topHighlight: 'Compras 66.7% abaixo da sua média',
    });
  });
});
