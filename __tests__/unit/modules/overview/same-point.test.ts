import { samePointCuts, toSamePoint } from '@modules/overview/helpers/same-point';

const sp = (value: string) => new Date(`${value}T03:00:00.000Z`);
const account = (id: string, day: string | null) => {
  let dataThrough: Date | null = null;
  if (day) dataThrough = sp(day);
  return { id, dataThrough };
};
const current = {
  start: sp('2026-12-05'),
  end: sp('2027-01-05'),
  previousStart: sp('2026-11-05'),
  today: sp('2026-12-25'),
};
const cut = (accountId: string, day: string) => ({ accountId, before: sp(day) });
const row = (type: 'income' | 'expense', total: number, accountType = 'checking' as const) => ({
  type,
  total,
  accountType,
});

describe('samePointCuts', () => {
  it('cuts each account at its own statement, in both periods', () => {
    const accounts = [account('chk', '2026-12-20'), account('card', '2026-12-10')];

    expect(samePointCuts({ ...current, accounts })).toEqual({
      through: sp('2026-12-20'),
      current: [cut('chk', '2026-12-21'), cut('card', '2026-12-11')],
      previous: [cut('chk', '2026-11-21'), cut('card', '2026-11-11')],
    });
  });

  it('cuts an account without statement at today', () => {
    const accounts = [account('chk', '2026-12-09'), account('cash', null)];

    expect(samePointCuts({ ...current, accounts })).toEqual({
      through: sp('2026-12-25'),
      current: [cut('chk', '2026-12-10'), cut('cash', '2026-12-26')],
      previous: [cut('chk', '2026-11-10'), cut('cash', '2026-11-26')],
    });
  });

  it('keeps an account whose statement stops before the period start', () => {
    const accounts = [account('chk', '2026-12-09'), account('card', '2026-12-02')];

    const result = samePointCuts({ ...current, accounts });

    expect(result?.through).toEqual(sp('2026-12-09'));
    expect(result?.current).toContainEqual(cut('card', '2026-12-03'));
    expect(result?.previous).toContainEqual(cut('card', '2026-11-03'));
  });

  it('cuts a past period at its last day', () => {
    const past = {
      start: sp('2026-11-05'),
      end: sp('2026-12-05'),
      previousStart: sp('2026-10-05'),
      today: sp('2026-12-25'),
    };
    const accounts = [account('chk', '2026-12-09'), account('card', '2026-11-20')];

    expect(samePointCuts({ ...past, accounts })).toEqual({
      through: sp('2026-12-04'),
      current: [cut('chk', '2026-12-05'), cut('card', '2026-11-21')],
      previous: [cut('chk', '2026-11-04'), cut('card', '2026-10-21')],
    });
  });

  it('has no cut when every statement stops before the period', () => {
    const accounts = [account('chk', '2026-12-01'), account('card', '2026-12-04')];

    expect(samePointCuts({ ...current, accounts })).toBeNull();
  });

  it('has no cut without accounts', () => {
    expect(samePointCuts({ ...current, accounts: [] })).toBeNull();
  });

  it('reduces every instant to its São Paulo day', () => {
    const result = samePointCuts({
      start: new Date('2026-12-05T20:00:00.000Z'),
      end: new Date('2027-01-05T20:00:00.000Z'),
      previousStart: new Date('2026-11-05T20:00:00.000Z'),
      today: new Date('2026-12-25T20:00:00.000Z'),
      // 02:00 UTC do dia 10 ainda é dia 9 em São Paulo.
      accounts: [{ id: 'chk', dataThrough: new Date('2026-12-10T02:00:00.000Z') }],
    });

    expect(result).toEqual({
      through: sp('2026-12-09'),
      current: [cut('chk', '2026-12-10')],
      previous: [cut('chk', '2026-11-10')],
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
