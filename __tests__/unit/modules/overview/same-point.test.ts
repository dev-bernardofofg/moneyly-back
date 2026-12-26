import { samePointCuts, toSamePoint } from '@modules/overview/helpers/same-point';

type Type = 'checking' | 'savings' | 'credit_card';

interface IBillDays {
  closingDay: number | null;
  dueDay: number | null;
}

const sp = (value: string) => new Date(`${value}T03:00:00.000Z`);
const account = (id: string, day: string | null, type: Type = 'checking') => {
  let dataThrough: Date | null = null;
  if (day) dataThrough = sp(day);
  const days: IBillDays = { closingDay: null, dueDay: null };
  return { id, type, dataThrough, ...days };
};
const card = (day: string | null, closingDay = 25, dueDay = 5) => ({
  ...account('card', day, 'credit_card'),
  closingDay,
  dueDay,
});
const current = {
  start: sp('2026-12-05'),
  end: sp('2027-01-05'),
  previousStart: sp('2026-11-05'),
  previousEnd: sp('2026-12-05'),
  today: sp('2026-12-25'),
};
const march = {
  start: sp('2027-03-05'),
  end: sp('2027-04-05'),
  previousStart: sp('2027-02-05'),
  previousEnd: sp('2027-03-05'),
  today: sp('2027-04-10'),
};
// Período pedido de 28 dias (05/02 a 04/03) contra um de 31 (05/01 a 04/02).
const february = {
  start: sp('2027-02-05'),
  end: sp('2027-03-05'),
  previousStart: sp('2027-01-05'),
  previousEnd: sp('2027-02-05'),
  today: sp('2027-04-10'),
};
// Período anterior fechado à mão: pega os fechamentos de 25/11 e 25/12.
const longPrevious = {
  start: sp('2026-12-27'),
  end: sp('2027-01-27'),
  previousStart: sp('2026-11-24'),
  previousEnd: sp('2026-12-27'),
  today: sp('2027-01-10'),
};
// Período pedido longo: pega os fechamentos de 25/12 e 25/01.
const longCurrent = { ...current, end: sp('2027-01-27'), today: sp('2027-01-10') };
const cut = (accountId: string, day: string) => ({ accountId, before: sp(day) });
const coverage = (days: Record<string, string>) => ({
  start: sp('2026-12-05'),
  throughByAccount: new Map(Object.entries(days).map(([id, day]) => [id, sp(day)])),
});
const row = (
  type: 'income' | 'expense',
  total: number,
  accountId = 'chk',
  accountType: Type = 'checking'
) => ({ accountId, type, total, accountType });

describe('samePointCuts', () => {
  it('cuts each account at its own statement, in both periods', () => {
    const accounts = [account('chk', '2026-12-20'), account('sav', '2026-12-10', 'savings')];

    expect(samePointCuts({ ...current, accounts })).toEqual({
      ...coverage({ chk: '2026-12-20', sav: '2026-12-10' }),
      current: [cut('chk', '2026-12-21'), cut('sav', '2026-12-11')],
      previous: [cut('chk', '2026-11-21'), cut('sav', '2026-11-11')],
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
    const accounts = [account('chk', '2026-12-09'), account('sav', '2026-12-02', 'savings')];

    const result = samePointCuts({ ...current, accounts });

    expect(result?.current).toContainEqual(cut('sav', '2026-12-03'));
    expect(result?.previous).toContainEqual(cut('sav', '2026-11-03'));
  });

  // Ciclo atual: 25/11 a 24/12. Anterior: 25/10 a 24/11.
  it('cuts a card by its billing cycle in both periods', () => {
    const accounts = [account('chk', '2026-12-20'), card('2026-12-10')];

    expect(samePointCuts({ ...current, accounts })).toEqual({
      ...coverage({ chk: '2026-12-20', card: '2026-12-10' }),
      current: [cut('chk', '2026-12-21'), cut('card', '2026-12-11')],
      previous: [cut('chk', '2026-11-21'), cut('card', '2026-11-10')],
    });
  });

  it('cuts a card without statement at today, by its cycle', () => {
    const result = samePointCuts({ ...current, accounts: [card(null)] });

    expect(result?.current).toEqual([cut('card', '2026-12-26')]);
    expect(result?.previous).toEqual([cut('card', '2026-11-25')]);
  });

  it.each([
    ['the day before its closing', '2026-11-24'],
    ['its closing day', '2026-11-25'],
  ])('leaves a card covered up to %s out of both sides', (_, day) => {
    const accounts = [account('chk', '2026-12-20'), card(day)];

    expect(samePointCuts({ ...current, accounts })).toEqual({
      ...coverage({ chk: '2026-12-20' }),
      current: [cut('chk', '2026-12-21')],
      previous: [cut('chk', '2026-11-21')],
    });
  });

  it('keeps the card once a day of the current cycle is covered', () => {
    const accounts = [account('chk', '2026-12-20'), card('2026-11-26')];

    const result = samePointCuts({ ...current, accounts });

    expect(result?.current).toContainEqual(cut('card', '2026-11-27'));
    expect(result?.previous).toContainEqual(cut('card', '2026-10-27'));
  });

  it('cuts a card without closing day like any other account', () => {
    const accounts = [account('chk', '2026-12-09'), account('card', '2026-12-02', 'credit_card')];

    const result = samePointCuts({ ...current, accounts });

    expect(result?.current).toContainEqual(cut('card', '2026-12-03'));
    expect(result?.previous).toContainEqual(cut('card', '2026-11-03'));
  });

  it('leaves the card out when a period has no closing inside', () => {
    const accounts = [account('chk', '2026-12-20'), card('2026-12-10')];

    const result = samePointCuts({ ...current, previousEnd: sp('2026-11-20'), accounts });

    expect(result?.current).toEqual([cut('chk', '2026-12-21')]);
    expect(result?.previous).toEqual([cut('chk', '2026-11-21')]);
  });

  it('cuts a past period at its last day', () => {
    const past = {
      start: sp('2026-11-05'),
      end: sp('2026-12-05'),
      previousStart: sp('2026-10-05'),
      previousEnd: sp('2026-11-05'),
      today: sp('2026-12-25'),
    };
    const accounts = [account('chk', '2026-12-09'), card('2026-11-20')];

    expect(samePointCuts({ ...past, accounts })).toMatchObject({
      current: [cut('chk', '2026-12-05'), cut('card', '2026-11-21')],
      previous: [cut('chk', '2026-11-05'), cut('card', '2026-10-22')],
    });
  });

  // Ciclo atual de 31 dias (28/02 a 30/03) contra um de 28 (31/01 a 27/02).
  it('covers the whole previous cycle when it is shorter than the current one', () => {
    const result = samePointCuts({ ...march, accounts: [card('2027-03-30', 31, 10)] });

    expect(result?.current).toEqual([cut('card', '2027-03-31')]);
    expect(result?.previous).toEqual([cut('card', '2027-02-28')]);
  });

  // Ciclo atual de 28 dias (25/02 a 24/03) contra um de 31 (25/01 a 24/02).
  it.each([
    [
      'the whole previous cycle when the bill is complete',
      '2027-03-24',
      '2027-03-25',
      '2027-02-25',
    ],
    ['the same number of days while the bill is partial', '2027-03-23', '2027-03-24', '2027-02-21'],
  ])('takes %s, with a longer previous cycle', (_, day, before, previousBefore) => {
    const result = samePointCuts({ ...march, accounts: [card(day)] });

    expect(result?.current).toEqual([cut('card', before)]);
    expect(result?.previous).toEqual([cut('card', previousBefore)]);
  });

  it.each([
    ['the whole previous period on its last day', '2027-03-04', '2027-03-05', '2027-02-05'],
    ['the same number of days before that', '2027-03-03', '2027-03-04', '2027-02-01'],
  ])('takes %s, with a longer previous period', (_, day, before, previousBefore) => {
    const result = samePointCuts({ ...february, accounts: [account('chk', day)] });

    expect(result?.current).toEqual([cut('chk', before)]);
    expect(result?.previous).toEqual([cut('chk', previousBefore)]);
  });

  it.each([
    ['the previous period has two closings', longPrevious],
    ['the requested period has two closings', longCurrent],
  ])('leaves the card out of both sides when %s', (_, periods) => {
    const accounts = [account('chk', '2027-01-05'), card('2027-01-05')];

    const result = samePointCuts({ ...periods, accounts });

    expect(result?.current.map(({ accountId }) => accountId)).toEqual(['chk']);
    expect(result?.previous.map(({ accountId }) => accountId)).toEqual(['chk']);
  });

  it('has no cut when every statement stops before the period', () => {
    const accounts = [account('chk', '2026-12-01'), card('2026-12-04')];

    expect(samePointCuts({ ...current, accounts })).toBeNull();
  });

  it.each([
    ['without accounts', []],
    ['when the only account is a card out of the comparison', [card('2026-11-24')]],
  ])('has no cut %s', (_, accounts) => {
    expect(samePointCuts({ ...current, accounts })).toBeNull();
  });

  it('reduces every instant to its São Paulo day', () => {
    const result = samePointCuts({
      start: new Date('2026-12-05T20:00:00.000Z'),
      end: new Date('2027-01-05T20:00:00.000Z'),
      previousStart: new Date('2026-11-05T20:00:00.000Z'),
      previousEnd: new Date('2026-12-05T20:00:00.000Z'),
      today: new Date('2026-12-25T20:00:00.000Z'),
      // 02:00 UTC do dia 10 ainda é dia 9 em São Paulo.
      accounts: [
        { ...account('chk', null), dataThrough: new Date('2026-12-10T02:00:00.000Z') },
        // Fechamento no dia do início: só vale com o início reduzido à meia-noite.
        card('2026-12-09', 5, 15),
      ],
    });

    expect(result).toEqual({
      ...coverage({ chk: '2026-12-09', card: '2026-12-09' }),
      current: [cut('chk', '2026-12-10'), cut('card', '2026-12-10')],
      // Cartão: a fatura de 05/12 está completa, contra o ciclo anterior inteiro (até 05/11).
      previous: [cut('chk', '2026-11-10'), cut('card', '2026-11-05')],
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
