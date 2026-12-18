import { spDayString, spMidnight } from '@core/helpers/dates';
import type { PeriodRange, TimelinePeriod } from '@modules/financial-period/financial-period.types';
import {
  containing,
  effectiveEnd,
  lastDayOf,
  missingPeriods,
  periodsBefore,
  pickContaining,
  planExtension,
  rangesToCover,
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

const row = (
  id: string,
  start: string,
  end: string,
  extra: Partial<TimelinePeriod> = {}
): TimelinePeriod => ({
  id,
  startDate: spMidnight(start),
  endDate: spMidnight(end),
  expectedEnd: null,
  isActive: true,
  ...extra,
});

describe('pickContaining', () => {
  it('prefers the open period, then an active one, then the latest start', () => {
    const old = row('old', '2026-12-01', '2026-12-31', { isActive: false });
    const active = row('active', '2026-11-20', '2026-12-20');
    const open = row('open', '2026-12-05', '2027-01-05', { expectedEnd: spMidnight('2027-01-05') });
    const date = spMidnight('2026-12-10');

    expect(pickContaining([old, active, open], date)).toBe(open);
    expect(pickContaining([old, active], date)).toBe(active);
    expect(
      pickContaining([old, row('later', '2026-12-02', '2026-12-30', { isActive: false })], date)!.id
    ).toBe('later');
  });

  it('returns null when nothing contains the date', () => {
    expect(
      pickContaining([row('a', '2026-12-05', '2027-01-05')], spMidnight('2027-01-05'))
    ).toBeNull();
  });
});

describe('rangesToCover', () => {
  const open = row('open', '2026-12-05', '2027-01-05', { expectedEnd: spMidnight('2027-01-05') });

  it('projects after the open period from its expected end', () => {
    expect(days(rangesToCover([open], spMidnight('2027-02-10')))).toEqual([
      ['2027-01-05', '2027-02-05'],
      ['2027-02-05', '2027-03-05'],
    ]);
  });

  it('anchors on the expected end day, not on tomorrow, once the open period was extended', () => {
    const extended = { ...open, endDate: spMidnight('2027-01-08') };

    expect(days(rangesToCover([extended], spMidnight('2027-02-10')))).toEqual([
      ['2027-01-08', '2027-02-05'],
      ['2027-02-05', '2027-03-05'],
    ]);
  });

  it('fills a hole only up to the date and never past the next stored start', () => {
    const before = row('before', '2026-09-05', '2026-10-05');
    const after = row('after', '2026-11-20', '2026-12-05');

    expect(days(rangesToCover([before, after], spMidnight('2026-10-10')))).toEqual([
      ['2026-10-05', '2026-11-05'],
    ]);
    expect(days(rangesToCover([before, after], spMidnight('2026-11-10')))).toEqual([
      ['2026-10-05', '2026-11-05'],
      ['2026-11-05', '2026-11-20'],
    ]);
  });

  it('creates monthly periods backward before the first one', () => {
    expect(days(rangesToCover([open], spMidnight('2026-10-20')))).toEqual([
      ['2026-10-05', '2026-11-05'],
      ['2026-11-05', '2026-12-05'],
    ]);
  });

  it('projects from the last future period after the open one', () => {
    const future = row('future', '2027-01-08', '2027-02-05');

    expect(
      days(
        rangesToCover(
          [{ ...open, endDate: spMidnight('2027-01-08') }, future],
          spMidnight('2027-02-05')
        )
      )
    ).toEqual([['2027-02-05', '2027-03-05']]);
  });

  it('returns nothing for an empty timeline', () => {
    expect(rangesToCover([], spMidnight('2027-02-05'))).toEqual([]);
  });
});

describe('planExtension', () => {
  const open = row('open', '2026-12-05', '2027-01-05', { expectedEnd: spMidnight('2027-01-05') });
  const january = row('january', '2027-01-05', '2027-02-05');
  const february = row('february', '2027-02-05', '2027-03-05');

  it('does nothing before the expected end', () => {
    expect(planExtension([open, january], spMidnight('2027-01-04'))).toBeNull();
  });

  it('moves the end to tomorrow and cuts the next period at it', () => {
    const plan = planExtension([open, january, february], spMidnight('2027-01-05'))!;

    expect(spDayString(plan.open.endDate)).toBe('2027-01-06');
    expect(plan.absorbedIds).toEqual([]);
    expect(
      plan.clipped.map(({ id, startDate, endDate }) => [
        id,
        spDayString(startDate),
        spDayString(endDate),
      ])
    ).toEqual([['january', '2027-01-06', '2027-02-05']]);
  });

  it('runs once: the extended timeline needs nothing on the same day', () => {
    const plan = planExtension([open, january], spMidnight('2027-01-05'))!;
    const extended = [
      { ...open, endDate: plan.open.endDate },
      { ...january, startDate: plan.clipped[0]!.startDate },
    ];

    expect(planExtension(extended, new Date('2027-01-05T22:00:00-03:00'))).toBeNull();
  });

  it('absorbs a future period that the new end covers', () => {
    const plan = planExtension(
      [
        { ...open, endDate: spMidnight('2027-02-01') },
        { ...january, startDate: spMidnight('2027-02-01') },
        february,
      ],
      spMidnight('2027-02-10')
    )!;

    expect(spDayString(plan.open.endDate)).toBe('2027-02-11');
    expect(plan.absorbedIds).toEqual(['january']);
    expect(plan.clipped.map(({ id, startDate }) => [id, spDayString(startDate)])).toEqual([
      ['february', '2027-02-11'],
    ]);
  });

  it('does nothing without an open period', () => {
    expect(planExtension([january], spMidnight('2027-03-01'))).toBeNull();
  });
});

describe('periodsBefore', () => {
  const open = row('open', '2026-12-05', '2027-01-05', { expectedEnd: spMidnight('2027-01-05') });

  it('walks back through stored periods and fills the missing months', () => {
    const october = row('october', '2026-10-05', '2026-11-05');

    expect(days(periodsBefore([open, october], open, 4))).toEqual([
      ['2026-12-05', '2027-01-05'],
      ['2026-11-05', '2026-12-05'],
      ['2026-10-05', '2026-11-05'],
      ['2026-09-05', '2026-10-05'],
    ]);
  });
});
