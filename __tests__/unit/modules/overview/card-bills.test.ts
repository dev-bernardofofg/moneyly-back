import { spMidnight } from '@core/helpers/dates';
import { toCardBillAmounts, toDueBills } from '@modules/overview/helpers/card-bills';

const due = spMidnight('2027-01-05');
const informedAt = spMidnight('2026-12-13');

const billed = (categoryId: string, total: number) => ({
  accountId: 'c',
  categoryId,
  categoryName: categoryId,
  total,
});
const installment = (categoryId: string, amount: number) => ({
  accountId: 'c',
  due,
  amount,
  categoryId,
  categoryName: categoryId,
});
const informed = (amount: number) => ({ accountId: 'c', due, amount, informedAt });

describe('toCardBillAmounts', () => {
  it('merges the projected installments into the categories', () => {
    const result = toCardBillAmounts(
      [billed('food', 30000), billed('home', 10000)],
      [installment('home', 25000), installment('toys', 5000)]
    );

    expect(result).toEqual({
      total: 70000,
      projected: 30000,
      informed: null,
      categories: [
        { categoryId: 'home', name: 'home', amount: 35000 },
        { categoryId: 'food', name: 'food', amount: 30000 },
        { categoryId: 'toys', name: 'toys', amount: 5000 },
      ],
    });
  });

  it('takes the informed amount without adding the installments on top of it', () => {
    const result = toCardBillAmounts([], [installment('home', 20000)], informed(80000));

    expect(result).toEqual({
      total: 80000,
      projected: 20000,
      informed: { amount: 80000, informedAt: informedAt.toISOString() },
      categories: [{ categoryId: 'home', name: 'home', amount: 20000 }],
    });
  });

  it('keeps the known total when it passes the informed amount, still reporting it', () => {
    const result = toCardBillAmounts([billed('food', 90000)], [], informed(80000));

    expect(result.total).toBe(90000);
    expect(result.informed).toEqual({ amount: 80000, informedAt: informedAt.toISOString() });
  });
});

describe('toDueBills', () => {
  it('keeps each sum in the bill the column points to', () => {
    expect(toDueBills([{ accountId: 'c', due, total: 1500 }])).toEqual([
      { accountId: 'c', due, amount: 1500 },
    ]);
  });
});
