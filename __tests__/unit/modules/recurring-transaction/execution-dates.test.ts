import { spMidnightOf } from '@core/helpers/dates';
import {
  calculateFirstExecution,
  calculateNextExecution,
} from '@modules/recurring-transaction/helpers/execution-dates';
import { occurrencesBetween } from '@modules/recurring-transaction/helpers/occurrences';
import { advanceSchedule } from '@modules/recurring-transaction/helpers/schedule';

const sp = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  return spMidnightOf(y, m - 1, d);
};

const freezeAt = (iso: string) =>
  jest.useFakeTimers({
    now: new Date(iso),
    doNotFake: ['nextTick', 'setImmediate', 'clearImmediate', 'setTimeout', 'clearTimeout'],
  });

afterEach(() => {
  jest.useRealTimers();
});

describe('yearly recurrence anchored on 29/02', () => {
  const yearly = {
    frequency: 'yearly' as const,
    dayOfMonth: 29,
    dayOfWeek: null,
    nextExecution: sp('2028-02-29'),
    totalInstallments: null,
    executedInstallments: 0,
  };

  it('clamps to 28/02 in a common year', () => {
    expect(calculateNextExecution('yearly', 29, null, sp('2028-02-29'))).toEqual(sp('2029-02-28'));
  });

  it('returns to 29/02 in the next leap year', () => {
    const { nextExecution } = advanceSchedule(yearly, sp('2032-02-29'));

    expect(nextExecution).toEqual(sp('2033-02-28'));
    expect(advanceSchedule(yearly, sp('2031-03-01')).nextExecution).toEqual(sp('2032-02-29'));
  });

  it('lists 29/02 again in the leap year projection', () => {
    const dates = occurrencesBetween(
      { ...yearly, startDate: null },
      sp('2028-03-01'),
      sp('2033-01-01')
    );

    expect(dates).toEqual([sp('2029-02-28'), sp('2030-02-28'), sp('2031-02-28'), sp('2032-02-29')]);
  });

  it('keeps the day of the reference when there is no anchor', () => {
    expect(calculateNextExecution('yearly', null, null, sp('2026-03-15'))).toEqual(
      sp('2027-03-15')
    );
  });
});

describe('calculateFirstExecution with a future start', () => {
  beforeEach(() => freezeAt('2026-12-23T15:00:00Z'));

  it('starts the monthly day from the start date, not from today', () => {
    expect(calculateFirstExecution('monthly', 10, null, sp('2027-03-01'))).toEqual(
      sp('2027-03-10')
    );
  });

  it('uses the start date itself when it falls on the chosen day', () => {
    expect(calculateFirstExecution('monthly', 10, null, sp('2027-03-10'))).toEqual(
      sp('2027-03-10')
    );
  });

  it('starts the weekly day on or after the start date', () => {
    const first = calculateFirstExecution('weekly', null, 1, sp('2027-03-03'));

    expect(first).toEqual(sp('2027-03-08'));
  });

  it('uses the start date for a yearly recurrence', () => {
    expect(calculateFirstExecution('yearly', 1, null, sp('2027-03-01'))).toEqual(sp('2027-03-01'));
  });

  it('ignores a start date that already passed', () => {
    expect(calculateFirstExecution('monthly', 10, null, sp('2026-06-01'))).toEqual(
      sp('2027-01-10')
    );
  });

  it('uses the stored anchor day for the first yearly execution', () => {
    expect(calculateFirstExecution('yearly', 10)).toEqual(sp('2027-12-10'));
    expect(calculateFirstExecution('yearly')).toEqual(sp('2027-12-23'));
  });

  it('behaves as before without a start date', () => {
    expect(calculateFirstExecution('monthly', 10)).toEqual(sp('2027-01-10'));
    expect(calculateFirstExecution('monthly', 28)).toEqual(sp('2026-12-28'));
  });
});
