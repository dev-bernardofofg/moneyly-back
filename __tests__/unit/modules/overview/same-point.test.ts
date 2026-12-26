import { samePointCutoff, toSamePoint } from '@modules/overview/helpers/same-point';

const sp = (value: string) => new Date(`${value}T03:00:00.000Z`);
const current = {
  start: sp('2026-12-05'),
  end: sp('2027-01-05'),
  previousStart: sp('2026-11-05'),
  today: sp('2026-12-25'),
};
const row = (type: 'income' | 'expense', total: number, accountType = 'checking' as const) => ({
  type,
  total,
  accountType,
});

describe('samePointCutoff', () => {
  it('cuts both periods at the last imported day', () => {
    expect(samePointCutoff({ ...current, coveredThrough: sp('2026-12-09') })).toEqual({
      through: sp('2026-12-09'),
      before: sp('2026-12-10'),
      previousBefore: sp('2026-11-10'),
    });
  });

  it('cuts a past period at its last day', () => {
    const past = {
      start: sp('2026-11-05'),
      end: sp('2026-12-05'),
      previousStart: sp('2026-10-05'),
      today: sp('2026-12-25'),
    };

    expect(samePointCutoff({ ...past, coveredThrough: sp('2026-12-09') })).toEqual({
      through: sp('2026-12-04'),
      before: sp('2026-12-05'),
      previousBefore: sp('2026-11-04'),
    });
  });

  it('has no cut when the statements stop before the period', () => {
    expect(samePointCutoff({ ...current, coveredThrough: sp('2026-12-01') })).toBeNull();
  });

  it('cuts at today when there is no imported statement', () => {
    expect(samePointCutoff({ ...current, coveredThrough: null })).toEqual({
      through: sp('2026-12-25'),
      before: sp('2026-12-26'),
      previousBefore: sp('2026-11-26'),
    });
  });

  it('reduces every instant to its São Paulo day', () => {
    const result = samePointCutoff({
      start: new Date('2026-12-05T20:00:00.000Z'),
      end: new Date('2027-01-05T20:00:00.000Z'),
      previousStart: new Date('2026-11-05T20:00:00.000Z'),
      today: new Date('2026-12-25T20:00:00.000Z'),
      // 02:00 UTC do dia 10 ainda é dia 9 em São Paulo.
      coveredThrough: new Date('2026-12-10T02:00:00.000Z'),
    });

    expect(result).toEqual({
      through: sp('2026-12-09'),
      before: sp('2026-12-10'),
      previousBefore: sp('2026-11-10'),
    });
  });
});

describe('toSamePoint', () => {
  it('returns the change of income and expense', () => {
    const result = toSamePoint(
      sp('2026-12-09'),
      [row('income', 520000), row('expense', 98000)],
      [row('income', 500000), row('expense', 144000)]
    );

    expect(result).toEqual({
      through: '2026-12-09T03:00:00.000Z',
      incomeDeltaPct: 4,
      expenseDeltaPct: -31.9,
    });
  });

  it('takes a card refund out of the expense', () => {
    const result = toSamePoint(
      sp('2026-12-09'),
      [
        { type: 'expense', total: 10000, accountType: 'credit_card' },
        { type: 'income', total: 2000, accountType: 'credit_card' },
      ],
      [row('expense', 10000)]
    );

    expect(result?.expenseDeltaPct).toBe(-20);
    expect(result?.incomeDeltaPct).toBeNull();
  });

  it('is null when one side has no rows', () => {
    expect(toSamePoint(sp('2026-12-09'), [row('expense', 1)], [])).toBeNull();
    expect(toSamePoint(sp('2026-12-09'), [], [row('expense', 1)])).toBeNull();
  });
});
