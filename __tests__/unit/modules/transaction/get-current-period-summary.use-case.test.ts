import { findCardIds } from '@modules/account';
import { financialPeriodService } from '@modules/financial-period';
import { transactionRepository } from '@modules/transaction/repositories/transaction.repository';
import { getCurrentPeriodSummaryUseCase } from '@modules/transaction/use-cases/get-current-period-summary.use-case';

jest.mock('@modules/account', () => ({ findCardIds: jest.fn() }));
jest.mock('@modules/financial-period');
jest.mock('@modules/transaction/repositories/transaction.repository');

const period = {
  id: 'dec',
  startDate: new Date('2026-12-01T03:00:00.000Z'),
  endDate: new Date('2027-01-01T03:00:00.000Z'),
};

const row = (type: 'income' | 'expense', amount: number, accountId: string) => ({
  type,
  amount,
  accountId,
  category: { id: 'shop', name: 'Shop' },
});

beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(findCardIds).mockResolvedValue(new Set(['card']));
  jest.mocked(financialPeriodService.ensureCurrentPeriodExists).mockResolvedValue(period as never);
});

describe('getCurrentPeriodSummaryUseCase', () => {
  it('reads the transactions of the open period by periodId, not by date', async () => {
    jest.mocked(transactionRepository.findByPeriodId).mockResolvedValue([]);

    await getCurrentPeriodSummaryUseCase('u');

    expect(transactionRepository.findByPeriodId).toHaveBeenCalledWith('u', 'dec');
    expect(transactionRepository.findByUserId).not.toHaveBeenCalled();
  });

  it('nets a card refund against the spending of its category', async () => {
    jest
      .mocked(transactionRepository.findByPeriodId)
      .mockResolvedValue([row('expense', 10000, 'card'), row('income', 10000, 'card')] as never);

    const summary = await getCurrentPeriodSummaryUseCase('u');

    expect(summary.byCategory).toEqual({ shop: 0 });
    expect(summary.totalExpenses).toBe(0);
    expect(summary.transactionsCount).toBe(2);
  });
});
