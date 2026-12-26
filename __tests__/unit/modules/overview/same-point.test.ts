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
const coverage = (days: Record<string, string>) => ({
  start: sp('2026-12-05'),
  throughByAccount: new Map(Object.entries(days).map(([id, day]) => [id, sp(day)])),
});
const row = (
  type: 'income' | 'expense',
  total: number,
  accountId = 'chk',
  accountType: 'checking' | 'credit_card' = 'checking'
) => ({ accountId, type, total, accountType });

describe('samePointCuts', () => {
  it('cuts each account at its own statement, in both periods', () => {
    const accounts = [account('chk', '2026-12-20'), account('card', '2026-12-10')];

    expect(samePointCuts({ ...current, accounts })).toEqual({
      ...coverage({ chk: '2026-12-20', card: '2026-12-10' }),
      current: [cut('chk', '2026-12-21'), cut('card', '2026-12-11')],
      previous: [cut('chk', '2026-11-21'), cut('card', '2026-11-11')],
    });
  });

  it('cuts an account without statement at today', () => {
    const accounts = [account('chk', '2026-12-09'), account('cash', null)];

    expect(samePointCuts({ ...current, accounts })).toEqual({
      ...coverage({ chk: '2026-12-09', cash: '2026-12-25' }),
      current: [cut('chk', '2026-12-10'), cut('cash', '2026-12-26')],
      previous: [cut('chk', '2026-11-10'), cut('cash', '2026-11-26')],
    });
  });

  it('keeps an account whose statement stops before the period start', () => {
    const accounts = [account('chk', '2026-12-09'), account('card', '2026-12-02')];

    const result = samePointCuts({ ...current, accounts });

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

    expect(samePointCuts({ ...past, accounts })).toMatchObject({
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
      ...coverage({ chk: '2026-12-09' }),
      current: [cut('chk', '2026-12-10')],
      previous: [cut('chk', '2026-11-10')],
    });
  });
});

describe('toSamePoint', () => {
  const chk = coverage({ chk: '2026-12-09' });

  it('returns the change of income and expense', () => {
    const result = toSamePoint(
      chk,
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
      coverage({ card: '2026-12-09', chk: '2026-12-09' }),
      [row('expense', 10000, 'card', 'credit_card'), row('income', 2000, 'card', 'credit_card')],
      [row('expense', 10000)]
    );

    expect(result?.expenseDeltaPct).toBe(-20);
    expect(result?.incomeDeltaPct).toBeNull();
  });

  it('dates the comparison by the latest cut among the accounts with rows', () => {
    const result = toSamePoint(
      coverage({ chk: '2026-12-09', card: '2026-12-20', sav: '2026-12-25' }),
      [row('expense', 100)],
      [row('expense', 100, 'card', 'credit_card')]
    );

    expect(result?.through).toBe('2026-12-20T03:00:00.000Z');
  });

  it('is null when the accounts with rows stop before the period', () => {
    const cardRows = [row('expense', 100, 'card', 'credit_card')];

    expect(
      toSamePoint(coverage({ chk: '2026-12-20', card: '2026-12-02' }), cardRows, cardRows)
    ).toBeNull();
  });

  it('is null when one side has no rows', () => {
    expect(toSamePoint(chk, [row('expense', 1)], [])).toBeNull();
    expect(toSamePoint(chk, [], [row('expense', 1)])).toBeNull();
  });
});
