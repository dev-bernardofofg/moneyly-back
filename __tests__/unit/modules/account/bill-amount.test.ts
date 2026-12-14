import { resolveBillAmount } from '@modules/account/helpers/bill-amount';

describe('resolveBillAmount', () => {
  it('uses the informed amount when it is higher than what is known', () => {
    expect(resolveBillAmount(30000, 80000)).toEqual({ amount: 80000, informedUsed: true });
  });

  it('keeps what is known when it is equal or higher', () => {
    expect(resolveBillAmount(80000, 80000)).toEqual({ amount: 80000, informedUsed: false });
    expect(resolveBillAmount(90000, 80000)).toEqual({ amount: 90000, informedUsed: false });
  });

  it('keeps what is known without an informed amount', () => {
    expect(resolveBillAmount(500, null)).toEqual({ amount: 500, informedUsed: false });
  });
});
