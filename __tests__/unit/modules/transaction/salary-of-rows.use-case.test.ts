import { spMidnight } from '@core/helpers/dates';
import { financialPeriodService } from '@modules/financial-period';
import { recurringTransactionRepository } from '@modules/recurring-transaction/repositories/recurring-transaction.repository';
import { transactionRepository } from '@modules/transaction/repositories/transaction.repository';
import { salaryOfPendingRows } from '@modules/transaction/use-cases/salary-of-rows.use-case';

jest.mock('@modules/financial-period');
jest.mock('@modules/recurring-transaction/repositories/recurring-transaction.repository');
jest.mock('@modules/transaction/repositories/transaction.repository');

const USER_ID = '11111111-1111-1111-1111-111111111111';
const SALARY = {
  id: 'salary',
  type: 'income',
  frequency: 'monthly',
  isActive: true,
  amount: 500000,
  dayOfMonth: 5,
  nextExecution: spMidnight('2026-12-05'),
};

describe('salaryOfPendingRows', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    jest.mocked(recurringTransactionRepository.findByUserId).mockResolvedValue([SALARY] as never);
    jest.mocked(transactionRepository.findByRecurringTransactionId).mockResolvedValue([]);
    jest.mocked(financialPeriodService.findPeriodRangeForDate).mockResolvedValue({
      startDate: spMidnight('2025-03-05'),
      endDate: spMidnight('2025-04-05'),
    });
  });

  it('reads the period of an old statement without creating periods', async () => {
    const views = await salaryOfPendingRows(USER_ID, { type: 'checking' }, [
      { externalId: 'row', type: 'income', amount: 500000, date: spMidnight('2025-03-05') },
    ]);

    expect(views.get('row')!.salaryOf).toMatchObject({
      periodStart: spMidnight('2025-03-05'),
      periodEnd: spMidnight('2025-04-05'),
    });
    expect(financialPeriodService.findPeriodRangeForDate).toHaveBeenCalledWith(
      USER_ID,
      spMidnight('2025-03-05')
    );
    expect(financialPeriodService.findOrCreatePeriodRowForDate).not.toHaveBeenCalled();
  });
});
