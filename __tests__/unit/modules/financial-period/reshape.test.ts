import { spDayString, spMidnight } from '@core/helpers/dates';
import type { PeriodRange, PeriodWindow } from '@modules/financial-period/financial-period.types';
import { orderRangeUpdates, planStart } from '@modules/financial-period/helpers/reshape';
import { isOverdue, projectFutures } from '@modules/financial-period/helpers/timeline';

const window = (id: string, start: string, end: string): PeriodWindow => ({
  id,
  startDate: spMidnight(start),
  endDate: spMidnight(end),
});

const days = (periods: PeriodRange[]) =>
  periods.map((p) => [spDayString(p.startDate), spDayString(p.endDate)]);

describe('projectFutures', () => {
  it('starts at the end of the open period and follows the expected end day', () => {
    const open = {
      startDate: spMidnight('2026-12-05'),
      endDate: spMidnight('2027-01-08'),
      expectedEnd: spMidnight('2027-01-05'),
    };

    expect(days(projectFutures(open, 2, open.endDate))).toEqual([
      ['2027-01-08', '2027-02-05'],
      ['2027-02-05', '2027-03-05'],
    ]);
  });

  it('adds periods until the rows of the old futures fit', () => {
    const open = {
      startDate: spMidnight('2026-12-16'),
      endDate: spMidnight('2026-12-25'),
      expectedEnd: spMidnight('2026-12-25'),
    };

    expect(days(projectFutures(open, 1, spMidnight('2027-02-05')))).toEqual([
      ['2026-12-25', '2027-01-25'],
      ['2027-01-25', '2027-02-25'],
    ]);
  });

  it('keeps day 31 after a short month', () => {
    const open = {
      startDate: spMidnight('2027-01-31'),
      endDate: spMidnight('2027-02-28'),
      expectedEnd: spMidnight('2027-02-28'),
    };

    expect(days(projectFutures(open, 2, open.endDate))).toEqual([
      ['2027-02-28', '2027-03-31'],
      ['2027-03-31', '2027-04-30'],
    ]);
  });
});

describe('isOverdue', () => {
  it('is overdue from the day of the exclusive expected end', () => {
    const expectedEnd = spMidnight('2027-01-05');

    expect(isOverdue(expectedEnd, spMidnight('2027-01-04'))).toBe(false);
    expect(isOverdue(expectedEnd, spMidnight('2027-01-05'))).toBe(true);
    expect(isOverdue(null, spMidnight('2027-01-05'))).toBe(false);
  });
});

describe('orderRangeUpdates', () => {
  it('moves the later period first when ranges shift forward onto each other', () => {
    const current = [
      window('jan', '2027-01-05', '2027-02-05'),
      window('feb', '2027-02-05', '2027-03-05'),
    ];
    const targets = [
      window('jan', '2027-02-05', '2027-03-05'),
      window('feb', '2027-03-05', '2027-04-05'),
    ];

    expect(orderRangeUpdates(current, targets).map(({ id }) => id)).toEqual(['feb', 'jan']);
  });

  it('skips ranges that did not change', () => {
    const current = [window('jan', '2027-01-05', '2027-02-05')];

    expect(orderRangeUpdates(current, current)).toEqual([]);
  });
});

describe('planStart', () => {
  it('lists each period once when the stored open period ended before the start', () => {
    const periods = [
      { ...window('dec', '2026-12-01', '2027-01-01'), expectedEnd: spMidnight('2027-01-01') },
      { ...window('jan', '2027-01-01', '2027-02-01'), expectedEnd: null },
    ].map((period) => ({ ...period, isActive: true }));

    const edit = planStart(
      periods,
      [],
      { startDate: spMidnight('2027-01-03'), expectedEnd: spMidnight('2027-02-03') },
      spMidnight('2027-01-03')
    );

    expect(edit.periods.map(({ id }) => id)).toEqual(['dec', 'jan']);
    expect(days(edit.periods)).toEqual([
      ['2026-12-01', '2027-01-03'],
      ['2027-01-03', '2027-02-03'],
    ]);
  });
});
