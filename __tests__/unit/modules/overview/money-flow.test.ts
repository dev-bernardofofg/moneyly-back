import { spMidnight as day } from '@core/helpers/dates';
import type { Account } from '@infra/db/schema.types';
import { identifyBill, settleableBills, sumTransfers } from '@modules/overview/helpers/money-flow';

const card = (id: string) => ({ id, name: id, closingDay: 28, dueDay: 7 }) as Account;
const due = day('2026-12-07');
const bills = [
  { accountId: 'a', due, amount: 72000 },
  { accountId: 'b', due, amount: 20000 },
];
const payment = (amount: number, date = '2026-12-04') => ({ amount, date: day(date) });

describe('identifyBill', () => {
  it('finds the card whose nearest closed bill has the same total', () => {
    expect(identifyBill(payment(20000), [card('a'), card('b')], bills)).toEqual({
      card: card('b'),
      dueDate: due,
    });
  });

  it.each([
    ['no bill has that total', payment(19999)],
    ['the bill is of another month', payment(20000, '2026-10-05')],
  ])('does not guess when %s', (_, paid) => {
    expect(identifyBill(paid, [card('a'), card('b')], bills)).toBeNull();
  });

  it('does not guess between two cards with the same total', () => {
    const same = bills.map((bill) => ({ ...bill, amount: 500 }));

    expect(identifyBill(payment(500), [card('a'), card('b')], same)).toBeNull();
  });

  it('names the only card even in a partial payment, without the bill', () => {
    expect(identifyBill(payment(100), [card('a')], bills)).toEqual({
      card: card('a'),
      dueDate: null,
    });
  });

  it('names the bill of the only card when the total matches', () => {
    expect(identifyBill(payment(72000), [card('a')], bills)).toEqual({
      card: card('a'),
      dueDate: due,
    });
  });

  it('keeps a card without closing and due days out of the candidates', () => {
    const bare = { id: 'a', name: 'a', closingDay: null, dueDay: null } as Account;

    expect(identifyBill(payment(72000), [bare, card('b')], bills)).toBeNull();
    expect(identifyBill(payment(72000), [bare], bills)).toEqual({ card: bare, dueDate: null });
  });

  it('finds nothing without a card', () => {
    expect(identifyBill(payment(20000), [], bills)).toBeNull();
  });
});

describe('settleableBills', () => {
  const projected = [{ accountId: 'a', due, amount: 100 }];

  it('leaves out a bill known only by predicted installments', () => {
    expect(settleableBills([], projected, [])).toEqual([]);
    expect(settleableBills([{ accountId: 'a', due, amount: 50 }], projected, [])).toEqual([
      { accountId: 'a', due, amount: 150 },
    ]);
  });

  it('takes the informed amount when it is higher than the known one', () => {
    const informed = [{ accountId: 'a', due, amount: 400, informedAt: day('2026-12-01') }];

    expect(settleableBills([], projected, informed)).toEqual([
      { accountId: 'a', due, amount: 400 },
    ]);
    expect(settleableBills([{ accountId: 'a', due, amount: 500 }], projected, informed)).toEqual([
      { accountId: 'a', due, amount: 600 },
    ]);
  });
});

describe('settleableBills with an informed amount and no purchase', () => {
  it('adds the installments before comparing with the informed amount', () => {
    const informed = [{ accountId: 'a', due, amount: 50, informedAt: day('2026-12-01') }];

    expect(settleableBills([], [{ accountId: 'a', due, amount: 100 }], informed)).toEqual([
      { accountId: 'a', due, amount: 100 },
    ]);
  });
});

describe('sumTransfers', () => {
  it('adds the transfers of each direction apart', () => {
    expect(
      sumTransfers([
        { fromAccountId: 'a', toAccountId: 'b', amount: 100 },
        { fromAccountId: 'b', toAccountId: 'a', amount: 30 },
        { fromAccountId: 'a', toAccountId: 'b', amount: 50 },
      ])
    ).toEqual([
      { fromAccountId: 'a', toAccountId: 'b', amount: 150, count: 2 },
      { fromAccountId: 'b', toAccountId: 'a', amount: 30, count: 1 },
    ]);
  });
});
