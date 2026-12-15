import { flowTotals } from '@modules/transaction/helpers/flow-totals';

const CARD = 'card';
const CHECKING = 'checking';
const cards = new Set([CARD]);

const row = (type: 'income' | 'expense', amount: number, accountId: string) => ({
  type,
  amount,
  accountId,
});

describe('flowTotals', () => {
  it('sums incomes and expenses of an account that is not a card', () => {
    const totals = flowTotals(
      [row('income', 50000, CHECKING), row('expense', 5000, CHECKING)],
      cards
    );

    expect(totals).toEqual({ income: 50000, expense: 5000 });
  });

  it('takes a card refund off the expenses instead of counting it as income', () => {
    const totals = flowTotals(
      [row('expense', 10000, CARD), row('income', 3000, CARD), row('income', 50000, CHECKING)],
      cards
    );

    expect(totals).toEqual({ income: 50000, expense: 7000 });
  });

  it('counts as income the part of the refunds that exceeds the expenses', () => {
    const totals = flowTotals([row('expense', 1000, CARD), row('income', 3000, CARD)], cards);

    expect(totals).toEqual({ income: 2000, expense: 0 });
  });
});
