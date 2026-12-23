import { expenseByCategory } from '@modules/transaction/helpers/expense-by-category';

const CARD = 'card';
const CHECKING = 'checking';
const cards = new Set([CARD]);

const row = (type: 'income' | 'expense', amount: number, accountId: string, category: string) => ({
  type,
  amount,
  accountId,
  category: { id: category, name: category },
});

describe('expenseByCategory', () => {
  it('sums the expenses of each category', () => {
    const totals = expenseByCategory(
      [row('expense', 10000, CHECKING, 'shop'), row('expense', 2500, CARD, 'shop')],
      cards
    );

    expect(totals).toEqual({ shop: 12500 });
  });

  it('lets a card refund offset the spending of its category', () => {
    const totals = expenseByCategory(
      [row('expense', 10000, CARD, 'shop'), row('income', 4000, CARD, 'shop')],
      cards
    );

    expect(totals).toEqual({ shop: 6000 });
  });

  it('keeps the category at zero when the refund cancels the purchase', () => {
    const totals = expenseByCategory(
      [row('expense', 10000, CARD, 'shop'), row('income', 10000, CARD, 'shop')],
      cards
    );

    expect(totals).toEqual({ shop: 0 });
  });

  it('does not count income as spending', () => {
    const totals = expenseByCategory(
      [row('income', 500000, CHECKING, 'salary'), row('expense', 3000, CHECKING, 'food')],
      cards
    );

    expect(totals).toEqual({ food: 3000 });
  });
});
