import { spMidnight } from '@core/helpers/dates';
import { predictedAfter } from '@modules/overview/helpers/free-balance-dates';
import { occurrencesBetween } from '@modules/recurring-transaction/helpers/occurrences';

const today = spMidnight('2026-12-10');
const rent = {
  frequency: 'monthly' as const,
  dayOfMonth: 10,
  dayOfWeek: null,
  startDate: null,
  nextExecution: today,
  totalInstallments: null,
  executedInstallments: 0,
};
const endOfMonth = spMidnight('2026-12-31');

describe('predictedAfter', () => {
  it('keeps the occurrence due today when the account has no coverage', () => {
    const after = predictedAfter(
      { type: 'checking', dataThrough: null, openingBalanceDate: null },
      today
    );

    expect(occurrencesBetween(rent, after, endOfMonth)).toEqual([today]);
  });

  it('leaves out the occurrence of the day the statement covers', () => {
    const after = predictedAfter(
      { type: 'checking', dataThrough: today, openingBalanceDate: null },
      today
    );

    expect(occurrencesBetween(rent, after, endOfMonth)).toEqual([]);
  });

  it('leaves out the occurrence of the day the opening balance was informed', () => {
    const after = predictedAfter(
      { type: 'checking', dataThrough: null, openingBalanceDate: today },
      today
    );

    expect(occurrencesBetween(rent, after, endOfMonth)).toEqual([]);
  });

  it('keeps the occurrence due today when the account is unknown', () => {
    expect(occurrencesBetween(rent, predictedAfter(undefined, today), endOfMonth)).toEqual([today]);
  });
});
