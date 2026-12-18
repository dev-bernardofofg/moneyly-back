import { spMidnight } from '@core/helpers/dates';
import { financialPeriodService } from '@modules/financial-period';
import { getWindow } from '@modules/overview/helpers/free-balance-window';
import { occurrencesBetween } from '@modules/recurring-transaction/helpers/occurrences';
import type { RecurrenceSchedule } from '@modules/recurring-transaction/recurring-transaction.types';

jest.mock('@modules/financial-period');
jest.mock('@modules/overtime/repositories/overtime.repository');

const USER_ID = '11111111-1111-1111-1111-111111111111';

const mockedService = financialPeriodService as jest.Mocked<typeof financialPeriodService>;

describe('getWindow', () => {
  beforeEach(() => {
    mockedService.ensureCurrentPeriodExists.mockResolvedValue({
      startDate: spMidnight('2026-12-01'),
      endDate: spMidnight('2026-12-20'),
    } as never);
  });

  it('ends exactly at the exclusive period end without salary', async () => {
    const { until, end } = await getWindow(USER_ID);

    expect(end).toEqual(spMidnight('2026-12-20'));
    expect(until).toEqual(spMidnight('2026-12-20'));
  });

  it('leaves out a commitment dated on the period end and keeps the day before', async () => {
    const { end } = await getWindow(USER_ID);
    const recurrenceOn = (day: string): RecurrenceSchedule => ({
      nextExecution: spMidnight(day),
      startDate: spMidnight(day),
      frequency: 'yearly',
      dayOfMonth: null,
      dayOfWeek: null,
      totalInstallments: null,
      executedInstallments: 0,
    });
    const after = spMidnight('2026-11-30');

    expect(occurrencesBetween(recurrenceOn('2026-12-19'), after, end)).toHaveLength(1);
    expect(occurrencesBetween(recurrenceOn('2026-12-20'), after, end)).toHaveLength(0);
  });

  it('ends at the salary date when there is one', async () => {
    const salaryDate = spMidnight('2026-12-05');

    const { until, end } = await getWindow(USER_ID, salaryDate);

    expect(end).toEqual(salaryDate);
    expect(until).toEqual(salaryDate);
  });
});
