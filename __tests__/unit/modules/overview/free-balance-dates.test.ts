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
  it('is today for an unknown account', () => {
    expect(predictedAfter(undefined, TODAY)).toBe(TODAY);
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

    expect(predictedAfter(account, TODAY)).toBe(TODAY);
  });
});
