import { spMidnight } from '@core/helpers/dates';
import { suggestRecurrences } from '@modules/subscription/helpers/recurring-suggestions';
import type {
  SuggestionInput,
  SuggestionTransaction,
} from '@modules/subscription/subscription.types';

const tx = (
  day: string,
  amount: number,
  over: Partial<SuggestionTransaction> = {}
): SuggestionTransaction =>
  ({
    id: `${day}-${amount}`,
    type: 'expense',
    title: 'Academia Azul',
    amount,
    description: null,
    date: spMidnight(day),
    periodId: null,
    accountId: 'checking',
    recurringTransactionId: null,
    overtimeRecordId: null,
    createdAt: spMidnight(day),
    updatedAt: spMidnight(day),
    category: { id: 'health', name: 'Saúde' },
    externalId: `ext-${day}-${amount}`,
    titleEdited: false,
    ...over,
  }) as SuggestionTransaction;

const suggest = (
  transactions: SuggestionTransaction[],
  over: Partial<SuggestionInput> = {}
): ReturnType<typeof suggestRecurrences> =>
  suggestRecurrences({
    transactions,
    recurrences: [],
    accounts: [],
    today: spMidnight('2026-03-20'),
    ...over,
  });

const twoMonths = (amount: number, over: Partial<SuggestionTransaction> = {}) => [
  tx('2026-02-10', amount, over),
  tx('2026-03-10', amount, over),
];

const salary = (day: string, amount: number) =>
  tx(day, amount, { type: 'income', title: 'Empresa Verde' });

describe('suggestRecurrences: monthly expense', () => {
  it('suggests the last value of two months within 15%', () => {
    const result = suggest([tx('2026-02-10', 50000), tx('2026-03-10', 55000)]);

    expect(result).toEqual([
      {
        key: 'academia azul',
        type: 'expense',
        title: 'Academia Azul',
        amount: 55000,
        minAmount: 50000,
        maxAmount: 55000,
        categoryId: 'health',
        accountId: 'checking',
        frequency: 'monthly',
        dayOfMonth: 10,
        dayOfWeek: null,
        occurrences: 2,
        lastDate: spMidnight('2026-03-10').toISOString(),
        isMissing: false,
        isSuggested: true,
      },
    ]);
  });

  it('does not suggest two months that differ by more than 15%', () => {
    expect(suggest([tx('2026-02-10', 40000), tx('2026-03-10', 50000)])).toEqual([]);
  });

  it('does not suggest two months when the key has another purchase', () => {
    const result = suggest([...twoMonths(50000), tx('2026-02-20', 9000)]);

    expect(result).toEqual([]);
  });

  it.each<[string, Partial<SuggestionTransaction>, number]>([
    ['below the minimum amount', {}, 800],
    ['in installments', { title: 'Academia Azul - Parcela 1/3' }, 9000],
  ])('counts a purchase %s before suggesting two months', (_case, over, amount) => {
    expect(suggest([...twoMonths(2500), tx('2026-02-20', amount, over)])).toEqual([]);
  });

  it('suggests three months even with another purchase of the same key', () => {
    const result = suggest([tx('2026-01-10', 50000), ...twoMonths(50000), tx('2026-02-20', 9000)]);

    expect(result).toEqual([expect.objectContaining({ amount: 50000, occurrences: 3 })]);
  });

  it.each([
    ['24 days', '2026-02-14'],
    ['36 days', '2026-02-02'],
  ])('does not chain charges %s apart', (_, previous) => {
    expect(suggest([tx(previous, 5000), tx('2026-03-10', 5000)])).toEqual([]);
  });

  it.each([
    ['25 days', '2026-02-13'],
    ['35 days', '2026-02-03'],
  ])('chains charges %s apart', (_, previous) => {
    expect(suggest([tx(previous, 5000), tx('2026-03-10', 5000)])).toHaveLength(1);
  });

  it('stops the chain at the first gap, walking back from the latest charge', () => {
    const result = suggest([tx('2025-09-10', 5000), tx('2026-01-10', 5000), ...twoMonths(5000)]);

    expect(result).toEqual([expect.objectContaining({ occurrences: 3 })]);
  });

  it('keeps only the highest value of the key', () => {
    const months = ['2026-01', '2026-02', '2026-03'];
    const result = suggest([
      ...months.map((month) => tx(`${month}-05`, 2000)),
      ...months.map((month) => tx(`${month}-10`, 9000)),
    ]);

    expect(result).toEqual([expect.objectContaining({ amount: 9000 })]);
  });
});

describe('suggestRecurrences: monthly income', () => {
  it('does not suggest an income seen in two months', () => {
    expect(suggest([salary('2026-02-05', 600000), salary('2026-03-05', 600000)])).toEqual([]);
  });

  it('suggests the smallest of three months, using the largest entry of each month', () => {
    const result = suggest([
      salary('2026-01-05', 600000),
      salary('2026-01-18', 10000),
      salary('2026-02-05', 700000),
      salary('2026-02-19', 20000),
      salary('2026-03-05', 900000),
      salary('2026-03-18', 30000),
    ]);

    expect(result).toEqual([
      expect.objectContaining({
        type: 'income',
        amount: 600000,
        minAmount: 600000,
        maxAmount: 900000,
        occurrences: 3,
        dayOfMonth: 5,
      }),
    ]);
  });

  it('reads the range from the last three months only', () => {
    const result = suggest([
      salary('2025-12-05', 100000),
      salary('2026-01-05', 600000),
      salary('2026-02-05', 700000),
      salary('2026-03-05', 800000),
    ]);

    expect(result).toEqual([
      expect.objectContaining({
        amount: 600000,
        minAmount: 600000,
        maxAmount: 800000,
        occurrences: 4,
      }),
    ]);
  });
});

describe('suggestRecurrences: income with the current month still open', () => {
  const today = spMidnight('2026-03-29');

  it('keeps the chain when only the first of two payments of the month has come', () => {
    const paydays = ['2025-12', '2026-01', '2026-02'].flatMap((month) => [
      salary(`${month}-27`, 300000),
      salary(`${month}-15`, 300000),
    ]);

    const result = suggest([salary('2026-03-15', 300000), ...paydays], { today });

    expect(result).toEqual([
      expect.objectContaining({
        amount: 300000,
        occurrences: 3,
        lastDate: spMidnight('2026-02-27').toISOString(),
        isMissing: false,
      }),
    ]);
  });

  it('keeps the chain when a small entry of the same key arrives this month', () => {
    const months = ['2025-12-28', '2026-01-28', '2026-02-28'].map((day) => salary(day, 500000));

    const result = suggest([...months, salary('2026-03-10', 8000)], { today });

    expect(result).toEqual([expect.objectContaining({ amount: 500000, occurrences: 3 })]);
  });

  // Mês fechado sem a entrada cheia: a cadeia continua quebrada.
  it('does not ignore a small entry of a month already closed', () => {
    const months = ['2025-12-28', '2026-01-28', '2026-02-28'].map((day) => salary(day, 500000));

    const result = suggest([...months, salary('2026-03-10', 8000)], {
      today: spMidnight('2026-04-02'),
    });

    expect(result).toEqual([]);
  });
});

describe('suggestRecurrences: weekly and yearly', () => {
  const weekly = (amounts: number[], over: Partial<SuggestionTransaction> = {}) =>
    ['2026-03-02', '2026-03-09', '2026-03-16'].map((day, index) => tx(day, amounts[index]!, over));

  it('suggests the average of a weekly expense on the weekday of the last one', () => {
    const result = suggest(weekly([2000, 2000, 2150]));

    expect(result).toEqual([
      expect.objectContaining({
        frequency: 'weekly',
        amount: 2050,
        minAmount: 2050,
        maxAmount: 2050,
        dayOfWeek: 1,
        dayOfMonth: null,
        occurrences: 3,
        lastDate: spMidnight('2026-03-16').toISOString(),
        isMissing: false,
      }),
    ]);
  });

  it('joins the titles of one key and takes account, category and title from the last', () => {
    const [first, second, third] = weekly([2000, 2000, 2000]);
    const result = suggest([
      { ...first!, title: 'DL*Musica P47F6' },
      { ...second!, title: 'DL*Musica Q11A2' },
      {
        ...third!,
        title: 'EBN*MUSICA',
        accountId: 'card',
        category: { id: 'fun', name: 'Lazer' },
      },
    ]);

    expect(result).toEqual([
      expect.objectContaining({
        key: 'musica',
        title: 'Musica',
        accountId: 'card',
        categoryId: 'fun',
      }),
    ]);
  });

  it('does not suggest a weekly income', () => {
    expect(suggest(weekly([2000, 2000, 2000], { type: 'income' }))).toEqual([]);
  });

  it('applies the exclusions to the weekly path', () => {
    expect(suggest(weekly([999, 999, 999]))).toEqual([]);
  });
});

describe('suggestRecurrences: what stays out', () => {
  it.each([
    ['an installment', 'Loja Azul - Parcela 2/10'],
    ['the IOF', 'IOF'],
    ['the IOF of a purchase', 'IOF de compra internacional'],
    ['a title without letters', '12345'],
  ])('leaves out %s', (_, title) => {
    expect(suggest(twoMonths(5000, { title }))).toEqual([]);
  });

  it('keeps a name that only starts with the letters of IOF', () => {
    expect(suggest(twoMonths(5000, { title: 'Iofitness' }))).toHaveLength(1);
  });

  it('leaves out values below R$ 10,00', () => {
    expect(suggest(twoMonths(999))).toEqual([]);
    expect(suggest(twoMonths(1000))).toHaveLength(1);
  });

  it.each([
    ['stored key', { statementKey: 'academia azul', title: 'Treino' }],
    ['title', { statementKey: null, title: 'Academia Azul' }],
  ])('leaves out a key that already has a recurrence, matched by %s', (_, recurrence) => {
    expect(suggest(twoMonths(5000), { recurrences: [recurrence] })).toEqual([]);
  });
});

describe('suggestRecurrences: account yield', () => {
  it('does not suggest the yield of a Nubank account as income', () => {
    const rows = ['2025-12-31', '2026-01-31', '2026-02-28'].map((day, index) =>
      tx(day, 4000 + index * 100, {
        type: 'income',
        title: 'Rendimento da conta',
        externalId: `nubank:conta:1-2:rendimento:${day}`,
      })
    );

    expect(suggest(rows)).toEqual([]);
  });
});

describe('suggestRecurrences: linked and savings entries', () => {
  it('leaves out a key that has a row linked to a recurrence with another title', () => {
    const result = suggest(
      [
        salary('2026-01-05', 600000),
        salary('2026-02-05', 600000),
        { ...salary('2026-03-05', 600000), recurringTransactionId: 'salary' },
      ],
      { recurrences: [{ statementKey: null, title: 'Salário' }] }
    );

    expect(result).toEqual([]);
  });

  it('never suggests money moved to or from the savings', () => {
    const withdraw = { type: 'income' as const, title: 'Dinheiro resgatado' };
    const result = suggest([
      tx('2026-01-05', 50000, withdraw),
      tx('2026-02-05', 50000, withdraw),
      tx('2026-03-05', 50000, withdraw),
      ...twoMonths(30000, { title: 'Dinheiro guardado' }),
    ]);

    expect(result).toEqual([]);
  });
});

describe('suggestRecurrences: identity of the suggestion', () => {
  it.each([
    ['edited by the user', { titleEdited: true }],
    ['typed by hand', { externalId: null }],
  ])('keeps the title %s', (_, over) => {
    const result = suggest(twoMonths(5000, { title: 'LOJA AZUL LTDA', ...over }));

    expect(result[0]!.title).toBe('LOJA AZUL LTDA');
  });

  it('cleans an imported title', () => {
    const result = suggest(twoMonths(5000, { title: 'LOJA AZUL LTDA' }));

    expect(result[0]!.title).toBe('Loja Azul');
  });

  it('takes account, category and day from the last charge', () => {
    const result = suggest([
      tx('2026-02-08', 5000),
      tx('2026-03-10', 5000, { accountId: 'card', category: { id: 'fun', name: 'Lazer' } }),
    ]);

    expect(result).toEqual([
      expect.objectContaining({ accountId: 'card', categoryId: 'fun', dayOfMonth: 10 }),
    ]);
  });

  it('suggests income and expense of one key apart, income first then higher value', () => {
    const result = suggest([
      ...twoMonths(90000, { title: 'Aluguel' }),
      ...twoMonths(5000, { title: 'Empresa Verde' }),
      salary('2026-01-05', 80000),
      salary('2026-02-05', 80000),
      salary('2026-03-05', 80000),
    ]);

    expect(result.map(({ type, amount }) => [type, amount])).toEqual([
      ['income', 80000],
      ['expense', 90000],
      ['expense', 5000],
    ]);
  });
});

describe('suggestRecurrences: missing charge', () => {
  const account = (id: string, day: string | null) => ({
    id,
    dataThrough: day ? spMidnight(day) : null,
  });

  it('marks and unchecks a charge 7 days after the expected day', () => {
    const early = suggest(twoMonths(5000), { today: spMidnight('2026-04-16') });
    const late = suggest(twoMonths(5000), { today: spMidnight('2026-04-17') });

    expect(early[0]).toMatchObject({ isMissing: false, isSuggested: true });
    expect(late[0]).toMatchObject({ isMissing: true, isSuggested: false });
  });

  it('drops a suggestion that missed two charges', () => {
    expect(suggest(twoMonths(5000), { today: spMidnight('2026-05-16') })).toHaveLength(1);
    expect(suggest(twoMonths(5000), { today: spMidnight('2026-05-17') })).toEqual([]);
  });

  it('counts the second expected day from the last charge, not from the cut first one', () => {
    const result = suggest([tx('2025-12-31', 5000), tx('2026-01-31', 5000)], {
      today: spMidnight('2026-04-05'),
    });

    expect(result).toEqual([expect.objectContaining({ isMissing: true })]);
  });

  it('only counts what the statement of the account of the last charge covers', () => {
    const result = suggest(
      [tx('2026-02-10', 5000, { accountId: 'card' }), tx('2026-03-10', 5000)],
      {
        today: spMidnight('2026-06-01'),
        accounts: [account('card', '2026-06-01'), account('checking', '2026-04-12')],
      }
    );

    expect(result).toEqual([expect.objectContaining({ isMissing: false })]);
  });

  it('uses today for an account without a covered date', () => {
    const result = suggest(twoMonths(5000), {
      today: spMidnight('2026-04-17'),
      accounts: [account('checking', null)],
    });

    expect(result).toEqual([expect.objectContaining({ isMissing: true })]);
  });
});

describe('suggestRecurrences: stopped weekly and yearly charges', () => {
  const weeks = ['2026-03-02', '2026-03-09', '2026-03-16'].map((day) => tx(day, 2000));
  const years = ['2023-03-10', '2024-03-10', '2025-03-10'].map((day) => tx(day, 30000));

  it.each([
    ['on time', '2026-03-20'],
    ['13 days after the last one', '2026-03-29'],
  ])('keeps a weekly expense checked %s', (_, today) => {
    const result = suggest(weeks, { today: spMidnight(today) });

    expect(result).toEqual([
      expect.objectContaining({ frequency: 'weekly', isMissing: false, isSuggested: true }),
    ]);
  });

  it.each([
    ['14', '2026-03-30'],
    ['20', '2026-04-05'],
  ])('unchecks a weekly expense %s days after the last one', (_, today) => {
    const result = suggest(weeks, { today: spMidnight(today) });

    expect(result).toEqual([
      expect.objectContaining({ frequency: 'weekly', isMissing: true, isSuggested: false }),
    ]);
  });

  it('drops a weekly expense 21 days after the last one', () => {
    expect(suggest(weeks, { today: spMidnight('2026-04-06') })).toEqual([]);
  });

  it.each([
    ['checked before the grace ends', '2026-03-16', false],
    ['missing after one year', '2026-03-17', true],
    ['still missing before the second grace ends', '2027-03-16', true],
  ])('keeps a yearly expense %s', (_, today, isMissing) => {
    const result = suggest(years, { today: spMidnight(today) });

    expect(result).toEqual([
      expect.objectContaining({
        frequency: 'yearly',
        dayOfMonth: 10,
        dayOfWeek: null,
        isMissing,
        isSuggested: !isMissing,
      }),
    ]);
  });

  it('drops a yearly expense after two years without it', () => {
    expect(suggest(years, { today: spMidnight('2027-03-17') })).toEqual([]);
  });

  it('does not let a stopped weekly charge hide a live monthly one of the same key', () => {
    const result = suggest([
      ...['2025-10-06', '2025-10-13', '2025-10-20'].map((day) => tx(day, 9000)),
      tx('2026-01-10', 2000),
      ...twoMonths(2000),
    ]);

    expect(result).toEqual([expect.objectContaining({ frequency: 'monthly', amount: 2000 })]);
  });

  it('prefers a live monthly charge over a bigger weekly one with one miss', () => {
    const result = suggest([
      ...['2026-02-16', '2026-02-23', '2026-03-02'].map((day) => tx(day, 9000)),
      tx('2026-01-10', 2000),
      ...twoMonths(2000),
    ]);

    expect(result).toEqual([
      expect.objectContaining({ frequency: 'monthly', amount: 2000, isMissing: false }),
    ]);
  });
});
