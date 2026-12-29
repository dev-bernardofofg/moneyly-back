import { spMidnight } from '@core/helpers/dates';
import { carriedBillOf } from '@modules/transaction/helpers/carried-bill';

const day = spMidnight('2026-12-02');
const carried = { externalId: 'carried', type: 'expense' as const, amount: 1000, date: day };
const payment = { externalId: 'payment', type: 'income' as const, amount: 20000, date: day };
const bill = {
  userId: 'user',
  accountId: 'card',
  dueDate: spMidnight('2027-01-04'),
  informedAt: spMidnight('2026-12-25'),
};

describe('carriedBillOf', () => {
  it('keeps the total of the file and the part that came from the previous bill', () => {
    expect(carriedBillOf(bill, 51000, [carried, payment])).toEqual([
      { ...bill, amount: 51000, carriedAmount: 1000 },
    ]);
  });

  it('writes nothing for a bill without carried balance', () => {
    expect(carriedBillOf(bill, 50000, [payment])).toEqual([]);
  });

  it('writes nothing when the client does not send the total', () => {
    expect(carriedBillOf(bill, undefined, [carried])).toEqual([]);
  });
});
