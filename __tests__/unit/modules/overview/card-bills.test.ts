import { spMidnight } from '@core/helpers/dates';
import {
  carryCreditToNextBill,
  toCardBillAmounts,
  toDueBills,
} from '@modules/overview/helpers/card-bills';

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

describe('carryCreditToNextBill', () => {
  const bill = (accountId: string, day: string, amount: number) => ({
    accountId,
    due: spMidnight(day),
    amount,
  });

  it('leaves positive bills untouched', () => {
    const bills = [bill('c', '2027-01-10', 5000), bill('c', '2027-02-10', 7000)];

    expect(carryCreditToNextBill(bills)).toEqual(bills);
  });

  it('moves a credit balance to the next bill of the same card', () => {
    const result = carryCreditToNextBill([
      bill('c', '2027-01-10', -10000),
      bill('c', '2027-02-10', 30000),
    ]);

    expect(result).toEqual([bill('c', '2027-01-10', 0), bill('c', '2027-02-10', 20000)]);
  });

  it('carries a credit through an empty bill until it is used', () => {
    const result = carryCreditToNextBill([
      bill('c', '2027-01-10', -10000),
      bill('c', '2027-02-10', 4000),
      bill('c', '2027-03-10', 9000),
    ]);

    expect(result.map(({ amount }) => amount)).toEqual([0, 0, 3000]);
  });

  it('drops a credit with no later bill', () => {
    expect(carryCreditToNextBill([bill('c', '2027-01-10', -10000)])).toEqual([
      bill('c', '2027-01-10', 0),
    ]);
  });

  it('never moves a credit to another card', () => {
    const result = carryCreditToNextBill([
      bill('a', '2027-01-10', -10000),
      bill('b', '2027-02-10', 5000),
    ]);

    expect(result).toEqual([bill('a', '2027-01-10', 0), bill('b', '2027-02-10', 5000)]);
  });

  it('nets the entries of the same due before carrying', () => {
    const result = carryCreditToNextBill([
      bill('c', '2027-01-10', 8000),
      bill('c', '2027-01-10', -3000),
      bill('c', '2027-02-10', 1000),
    ]);

    expect(result.map(({ amount }) => amount)).toEqual([5000, 1000]);
  });
});
