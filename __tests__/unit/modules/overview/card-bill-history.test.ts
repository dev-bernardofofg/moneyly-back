import { spMidnight } from '@core/helpers/dates';
import {
  historyDueDates,
  toHistoryBills,
  toInstallmentItems,
} from '@modules/overview/helpers/card-bill-history';

const day = (value: string) => spMidnight(value);
const card = { dueDay: 7 };
const openDue = day('2027-01-07');

const known = (due: string, amount: number) => ({ accountId: 'c', due: day(due), amount });
const posted = (title: string, number: number, total: number, due: string, amount: number) => ({
  accountId: 'c',
  title,
  number,
  total,
  amount,
  due: day(due),
  dueDay: 7,
  categoryId: 'k',
  categoryName: 'Compras',
});
const projected = (title: string, number: number, total: number, due: string, amount: number) => ({
  accountId: 'c',
  title,
  number,
  total,
  amount,
  due: day(due),
  categoryId: 'k',
  categoryName: 'Compras',
});
const payment = (due: string) => ({
  id: 'p',
  userId: 'u',
  accountId: 'c',
  dueDate: day(due),
  source: 'manual' as const,
  paidAt: day(due),
  createdAt: day(due),
});
const informed = (due: string, amount: number) => ({
  accountId: 'c',
  due: day(due),
  amount,
  informedAt: day('2026-12-13'),
});

const category = (due: string, categoryId: string, total: number) => ({
  due: day(due),
  categoryId,
  categoryName: categoryId,
  total,
});

describe('historyDueDates', () => {
  it('lists one due date a month from the first known bill to the last projected one', () => {
    expect(historyDueDates(card, openDue, day('2026-11-07'), day('2027-03-07'))).toEqual(
      ['2026-11-07', '2026-12-07', '2027-01-07', '2027-02-07', '2027-03-07'].map(day)
    );
  });

  it('goes back twelve bills at most', () => {
    const dues = historyDueDates(card, openDue, day('2025-05-07'), null);

    expect(dues).toHaveLength(13);
    expect(dues[0]).toEqual(day('2026-01-07'));
  });

  it('goes ahead twelve bills at most', () => {
    const dues = historyDueDates(card, openDue, null, day('2029-01-07'));

    expect(dues).toHaveLength(13);
    expect(dues.at(-1)).toEqual(day('2028-01-07'));
  });

  it('shows only the open bill of a card with no history', () => {
    expect(historyDueDates(card, openDue, null, null)).toEqual([openDue]);
  });

  it('uses the last day of a month that is too short for the due day', () => {
    const dues = historyDueDates({ dueDay: 31 }, day('2027-03-31'), day('2027-01-31'), null);

    expect(dues).toEqual(['2027-01-31', '2027-02-28', '2027-03-31'].map(day));
  });
});

describe('toHistoryBills', () => {
  const base = {
    openDue,
    known: [],
    posted: [],
    projected: [],
    informed: [],
    payments: [],
    categoryTotals: [],
  };

  it('splits each bill by category, projected installments included', () => {
    const [bill] = toHistoryBills({
      ...base,
      dues: [day('2027-01-07')],
      known: [known('2027-01-07', 30000)],
      projected: [projected('LG', 2, 5, '2027-01-07', 52944)],
      categoryTotals: [
        category('2027-01-07', 'food', 35000),
        category('2027-01-07', 'fun', -5000),
        category('2026-12-07', 'food', 99),
      ],
    });

    expect(bill!.projected).toBe(52944);
    expect(bill!.categories).toEqual([
      { categoryId: 'k', name: 'Compras', amount: 52944 },
      { categoryId: 'food', name: 'food', amount: 35000 },
      { categoryId: 'fun', name: 'fun', amount: -5000 },
    ]);
    expect(bill!.categories.reduce((sum, { amount }) => sum + amount, 0)).toBe(bill!.total);
  });

  it('reports a paid bill with its entries', () => {
    const [bill] = toHistoryBills({
      ...base,
      dues: [day('2026-12-07')],
      known: [known('2026-12-07', 728523)],
      posted: [posted('LG', 1, 5, '2026-12-07', 273677)],
      payments: [payment('2026-12-07')],
    });

    expect(bill).toEqual({
      dueDate: day('2026-12-07'),
      status: 'closed',
      total: 728523,
      installments: 273677,
      other: 454846,
      informed: null,
      payment: { paidAt: day('2026-12-07'), source: 'manual' },
      projected: 0,
      categories: [],
    });
  });

  it('gives a paid bill with no entries yet the same total the dashboard shows', () => {
    const [bill] = toHistoryBills({
      ...base,
      dues: [openDue],
      projected: [projected('LG', 2, 5, '2027-01-07', 95934)],
      informed: [informed('2027-01-07', 233637)],
      payments: [payment('2027-01-07')],
    });

    expect(bill).toMatchObject({
      total: 233637,
      installments: 95934,
      other: 137703,
      informed: 233637,
      payment: { source: 'manual' },
    });
  });

  it('keeps a closed bill without payment as closed and pending', () => {
    const [bill] = toHistoryBills({
      ...base,
      dues: [day('2026-12-07')],
      known: [known('2026-12-07', 50000)],
    });

    expect(bill).toMatchObject({ status: 'closed', total: 50000, payment: null });
  });

  it('uses the informed amount of the open bill when it is greater', () => {
    const [bill] = toHistoryBills({
      ...base,
      dues: [openDue],
      projected: [projected('LG', 2, 5, '2027-01-07', 95934)],
      informed: [informed('2027-01-07', 233637)],
    });

    expect(bill).toEqual({
      dueDate: openDue,
      status: 'open',
      total: 233637,
      installments: 95934,
      other: 137703,
      informed: 233637,
      payment: null,
      projected: 95934,
      categories: [{ categoryId: 'k', name: 'Compras', amount: 95934 }],
    });
  });

  it('marks a bill after the open one as projected, made of installments only', () => {
    const [bill] = toHistoryBills({
      ...base,
      dues: [day('2027-02-07')],
      projected: [projected('LG', 3, 5, '2027-02-07', 95934)],
    });

    expect(bill).toMatchObject({
      status: 'projected',
      total: 95934,
      installments: 95934,
      other: 0,
    });
  });

  it('never reports a negative amount when refunds exceed the other purchases', () => {
    const [bill] = toHistoryBills({
      ...base,
      dues: [day('2026-12-07')],
      known: [known('2026-12-07', 1000)],
      posted: [posted('LG', 1, 5, '2026-12-07', 5000)],
    });

    expect(bill).toMatchObject({ total: 1000, installments: 1000, other: 0 });
  });

  it('fills a month with no entries with zeros', () => {
    const [bill] = toHistoryBills({ ...base, dues: [day('2026-11-07')] });

    expect(bill).toEqual({
      dueDate: day('2026-11-07'),
      status: 'closed',
      total: 0,
      installments: 0,
      other: 0,
      informed: null,
      payment: null,
      projected: 0,
      categories: [],
    });
  });
});

describe('toInstallmentItems', () => {
  const dues = ['2026-12-07', '2027-01-07', '2027-02-07', '2027-03-07', '2027-04-07'].map(day);
  const pendingFrom = day('2026-12-07');
  // Extrato sem alcançar nenhum vencimento da série.
  const calendar = { today: day('2026-12-27'), coverage: day('2026-12-01') };
  const lg = [
    projected('LG', 2, 5, '2027-01-07', 52944),
    projected('LG', 3, 5, '2027-02-07', 52944),
    projected('LG', 4, 5, '2027-03-07', 52944),
    projected('LG', 5, 5, '2027-04-07', 52944),
  ];

  it('lists each installment of a purchase and what is left to pay', () => {
    const items = toInstallmentItems(
      [posted('LG', 1, 5, '2026-12-07', 52944)],
      lg,
      dues,
      [day('2026-12-07')],
      pendingFrom,
      calendar
    );

    expect(items).toEqual([
      {
        title: 'LG',
        amount: 52944,
        count: 5,
        remaining: 211776,
        installments: [
          { number: 1, dueDate: day('2026-12-07'), projected: false, amount: 52944 },
          { number: 2, dueDate: day('2027-01-07'), projected: true, amount: 52944 },
          { number: 3, dueDate: day('2027-02-07'), projected: true, amount: 52944 },
          { number: 4, dueDate: day('2027-03-07'), projected: true, amount: 52944 },
          { number: 5, dueDate: day('2027-04-07'), projected: true, amount: 52944 },
        ],
      },
    ]);
  });

  it('gives each installment its own amount when they differ by cents', () => {
    const [item] = toInstallmentItems(
      [posted('LG', 1, 3, '2026-12-07', 3334)],
      [projected('LG', 2, 3, '2027-01-07', 3333), projected('LG', 3, 3, '2027-02-07', 3332)],
      dues,
      [],
      pendingFrom,
      calendar
    );

    expect(item!.installments.map(({ amount }) => amount)).toEqual([3334, 3333, 3332]);
  });

  it('leaves out a purchase that ended before the first column', () => {
    const old = [posted('PIX', 3, 3, '2026-10-07', 177743)];

    expect(toInstallmentItems(old, [], dues, [], pendingFrom, calendar)).toEqual([]);
  });

  it('orders the purchases by what is left to pay', () => {
    const airbnb = [projected('Airbnb', 2, 4, '2027-01-07', 16750)];
    const items = toInstallmentItems([], [...airbnb, ...lg], dues, [], pendingFrom, calendar);

    expect(items.map(({ title }) => title)).toEqual(['LG', 'Airbnb']);
  });

  it('counts an installment beyond the last column as left to pay without listing it', () => {
    const short = dues.slice(0, 2);
    const [item] = toInstallmentItems([], lg, short, [], pendingFrom, calendar);

    expect(item!.installments).toHaveLength(1);
    expect(item!.remaining).toBe(211776);
  });

  it('does not count an old bill that was never marked paid as left to pay', () => {
    const pix = [
      posted('PIX', 2, 3, '2026-11-07', 177743),
      posted('PIX', 3, 3, '2026-12-07', 177743),
    ];
    const withNovember = [day('2026-11-07'), ...dues];
    const [item] = toInstallmentItems(
      pix,
      [],
      withNovember,
      [day('2026-12-07')],
      pendingFrom,
      calendar
    );

    expect(item!.remaining).toBe(0);
    expect(item!.installments).toHaveLength(2);
  });

  it('does not join a purchase that ended before the first column to a new identical one', () => {
    const old = [posted('LG', 5, 5, '2026-06-07', 52944)];
    const [item] = toInstallmentItems(old, lg, dues, [], pendingFrom, calendar);

    expect(item!.installments.map(({ number }) => number)).toEqual([2, 3, 4, 5]);
    expect(item!.remaining).toBe(211776);
  });

  const single = [posted('LG', 1, 5, '2026-12-07', 52944)];
  const covered = { today: day('2026-12-27'), coverage: day('2026-12-18') };
  const remainingOf = (lines: typeof single, paidDues: Date[], coverage = covered) =>
    toInstallmentItems(lines, lg, dues, paidDues, pendingFrom, coverage)[0]!.remaining;

  it('does not count an unmarked past bill the statement already covers', () => {
    expect(remainingOf(single, [])).toBe(211776);
  });

  it('counts an unmarked past bill the statement has not reached', () => {
    expect(remainingOf(single, [], calendar)).toBe(264720);
  });

  it('does not count a paid bill the statement has not reached', () => {
    expect(remainingOf(single, [day('2026-12-07')], calendar)).toBe(211776);
  });

  it('counts a bill still to fall due even when the coverage is past it', () => {
    const ahead = { today: day('2026-12-27'), coverage: day('2027-05-01') };

    expect(remainingOf(single, [], ahead)).toBe(211776);
  });
});
