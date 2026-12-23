import { occurrencesBetween } from '@modules/recurring-transaction/helpers/occurrences';
import { spMidnight } from '@core/helpers/dates';
import {
  checkingCoverage,
  nextDay,
  predictedAfter,
} from '@modules/overview/helpers/free-balance-dates';

const TODAY = new Date('2026-03-10T03:00:00.000Z');
const EARLIER = new Date('2026-03-01T03:00:00.000Z');
const LATER = new Date('2026-03-20T03:00:00.000Z');

describe('nextDay', () => {
  it('returns the next Sao Paulo midnight', () => {
    expect(nextDay(new Date('2026-03-10T15:00:00.000Z')).toISOString()).toBe(
      '2026-03-11T03:00:00.000Z'
    );
  });
});

describe('checkingCoverage', () => {
  it('is today without any coverage date', () => {
    expect(checkingCoverage([{ dataThrough: null, openingBalanceDate: null }], TODAY)).toBe(TODAY);
  });

  it('is the latest of the import and opening balance dates across accounts', () => {
    const coverage = checkingCoverage(
      [
        { dataThrough: EARLIER, openingBalanceDate: null },
        { dataThrough: null, openingBalanceDate: LATER },
      ],
      TODAY
    );

    expect(coverage).toEqual(LATER);
  });
});

describe('predictedAfter', () => {
  it('is the end of yesterday for an unknown account, so today still counts', () => {
    expect(predictedAfter(undefined, TODAY).toISOString()).toBe('2026-03-10T02:59:59.999Z');
  });

  it('is the end of the imported statement when there is one', () => {
    const account = { type: 'checking' as const, dataThrough: EARLIER, openingBalanceDate: null };

    expect(predictedAfter(account, TODAY)).toBe(EARLIER);
  });

  it('prefers a checking opening balance date beyond the coverage', () => {
    const account = { type: 'checking' as const, dataThrough: EARLIER, openingBalanceDate: LATER };

    expect(predictedAfter(account, TODAY)).toBe(LATER);
  });

  it('ignores the opening balance date of a card', () => {
    const account = {
      type: 'credit_card' as const,
      dataThrough: null,
      openingBalanceDate: LATER,
    };

    expect(predictedAfter(account, TODAY).toISOString()).toBe('2026-03-10T02:59:59.999Z');
  });
});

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

describe('predictedAfter with recurring occurrences', () => {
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
