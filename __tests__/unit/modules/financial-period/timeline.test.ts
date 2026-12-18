import { spDayString, spMidnight } from '@core/helpers/dates';
import type { PeriodRange } from '@modules/financial-period/financial-period.types';
import {
  containing,
  effectiveEnd,
  lastDayOf,
  missingPeriods,
} from '@modules/financial-period/helpers/timeline';

const range = (start: string, end: string): PeriodRange => ({
  startDate: spMidnight(start),
  endDate: spMidnight(end),
});

const days = (periods: PeriodRange[]) =>
  periods.map((p) => [spDayString(p.startDate), spDayString(p.endDate)]);

describe('containing', () => {
  const first = range('2026-12-05', '2027-01-05');
  const second = range('2027-01-05', '2027-02-05');

  it('includes the start day', () => {
    expect(containing([first, second], spMidnight('2026-12-05'))).toBe(first);
  });

  it('gives the endDate to the following period', () => {
    expect(containing([first, second], spMidnight('2027-01-05'))).toBe(second);
  });

  it('includes an instant late on the last day', () => {
    expect(containing([first, second], spMidnight('2027-01-04'))).toBe(first);
    expect(containing([first], new Date('2027-01-04T23:59:59-03:00'))).toBe(first);
  });

  it('returns null outside the timeline', () => {
    expect(containing([first, second], spMidnight('2026-12-04'))).toBeNull();
    expect(containing([first, second], spMidnight('2027-02-05'))).toBeNull();
    expect(containing([], spMidnight('2027-01-05'))).toBeNull();
  });
});

describe('missingPeriods', () => {
  it('creates monthly periods forward until the date is contained', () => {
    const created = missingPeriods([range('2026-12-05', '2027-01-05')], spMidnight('2027-03-10'));

    expect(days(created)).toEqual([
      ['2027-01-05', '2027-02-05'],
      ['2027-02-05', '2027-03-05'],
      ['2027-03-05', '2027-04-05'],
    ]);
  });

  it('creates monthly periods backward, in chronological order', () => {
    const created = missingPeriods([range('2026-12-05', '2027-01-05')], spMidnight('2026-10-20'));

    expect(days(created)).toEqual([
      ['2026-10-05', '2026-11-05'],
      ['2026-11-05', '2026-12-05'],
    ]);
  });

  it('projects from the latest and earliest periods of an unsorted timeline', () => {
    const periods = [range('2027-01-05', '2027-02-05'), range('2026-12-05', '2027-01-05')];

    expect(days(missingPeriods(periods, spMidnight('2027-02-05')))).toEqual([
      ['2027-02-05', '2027-03-05'],
    ]);
    expect(days(missingPeriods(periods, spMidnight('2026-12-04')))).toEqual([
      ['2026-11-05', '2026-12-05'],
    ]);
  });

  it('returns nothing when the date is already contained or there is no period', () => {
    const periods = [range('2026-12-05', '2027-01-05')];

    expect(missingPeriods(periods, spMidnight('2026-12-05'))).toEqual([]);
    expect(missingPeriods(periods, spMidnight('2027-01-04'))).toEqual([]);
    expect(missingPeriods([], spMidnight('2027-01-04'))).toEqual([]);
  });

  it('clamps short months and returns to day 31', () => {
    const created = missingPeriods([range('2026-12-31', '2027-01-31')], spMidnight('2027-05-01'));

    expect(days(created)).toEqual([
      ['2027-01-31', '2027-02-28'],
      ['2027-02-28', '2027-03-31'],
      ['2027-03-31', '2027-04-30'],
      ['2027-04-30', '2027-05-31'],
    ]);
  });

  it.each([
    ['31', '2026-12-31', ['01-31', '02-28', '03-31', '04-30', '05-31']],
    ['30', '2026-12-30', ['01-30', '02-28', '03-30', '04-30', '05-30']],
  ])('does not drift from day %s across repeated forward calls', (_day, start, ends) => {
    let periods = [range(start, `2027-${ends[0]}`)];

    for (const end of ends.slice(1)) {
      const lastEnd = periods[periods.length - 1]!.endDate;
      periods = [...periods, ...missingPeriods(periods, lastEnd)];
      expect(spDayString(periods[periods.length - 1]!.endDate)).toBe(`2027-${end}`);
    }

    expect(periods).toHaveLength(ends.length);
  });

  it('keeps day 31 backward when the first stored period starts on a clamped day', () => {
    const created = missingPeriods([range('2027-02-28', '2027-03-31')], spMidnight('2027-01-15'));

    expect(days(created)).toEqual([
      ['2026-12-31', '2027-01-31'],
      ['2027-01-31', '2027-02-28'],
    ]);
  });

  it('projects forward from the chosen end day and backward from the start day', () => {
    const periods = [range('2026-11-10', '2026-12-23')];

    expect(days(missingPeriods(periods, spMidnight('2027-01-25')))).toEqual([
      ['2026-12-23', '2027-01-23'],
      ['2027-01-23', '2027-02-23'],
    ]);
    expect(days(missingPeriods(periods, spMidnight('2026-10-15')))).toEqual([
      ['2026-10-10', '2026-11-10'],
    ]);
  });
});

describe('effectiveEnd', () => {
  const expected = spMidnight('2027-01-05');

  it('keeps the expected end while it is in the future', () => {
    expect(spDayString(effectiveEnd(expected, spMidnight('2027-01-04')))).toBe('2027-01-05');
  });

  it('moves to tomorrow on the expected end day', () => {
    expect(spDayString(effectiveEnd(expected, spMidnight('2027-01-05')))).toBe('2027-01-06');
  });

  it('moves to the midnight after today once overdue', () => {
    const today = new Date('2027-03-31T18:30:00-03:00');

    expect(effectiveEnd(expected, today)).toEqual(spMidnight('2027-04-01'));
  });
});

describe('lastDayOf', () => {
  it.each([
    ['2027-01-05', '2027-01-04'],
    ['2027-03-01', '2027-02-28'],
    ['2027-01-01', '2026-12-31'],
  ])('the last day before %s is %s', (endDate, lastDay) => {
    expect(lastDayOf(spMidnight(endDate))).toEqual(spMidnight(lastDay));
  });
});
