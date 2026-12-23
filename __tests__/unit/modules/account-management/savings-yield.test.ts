import { spMidnight } from '@core/helpers/dates';
import { estimateSavingsYield } from '@modules/account-management/helpers/savings-yield';

const rate = (day: string, value = 0.055131) => ({ date: spMidnight(day), rate: value });

describe('estimateSavingsYield', () => {
  const since = spMidnight('2026-12-14');

  it('earns the daily CDI share on the balance', () => {
    const result = estimateSavingsYield({
      openingBalance: 1000000,
      since,
      cdiPercent: 100,
      rates: [rate('2026-12-14')],
      legs: [],
    });

    expect(result).toEqual({ estimatedYield: 551, yieldThrough: spMidnight('2026-12-14') });
  });

  it('does not earn nor subtract on a negative balance', () => {
    const result = estimateSavingsYield({
      openingBalance: -40000,
      since,
      cdiPercent: 100,
      rates: [rate('2026-12-14'), rate('2026-12-15')],
      legs: [],
    });

    expect(result).toEqual({ estimatedYield: 0, yieldThrough: spMidnight('2026-12-15') });
  });

  it('stops earning the day a withdrawal makes the balance negative', () => {
    const result = estimateSavingsYield({
      openingBalance: 10000,
      since,
      cdiPercent: 100,
      rates: [rate('2026-12-14'), rate('2026-12-15')],
      legs: [{ accountId: 'a', type: 'expense', amount: 50000, date: spMidnight('2026-12-15') }],
    });

    expect(result.estimatedYield).toBe(6);
  });

  it('starts earning again once a deposit lifts the balance above zero', () => {
    const result = estimateSavingsYield({
      openingBalance: -5000,
      since,
      cdiPercent: 100,
      rates: [rate('2026-12-14'), rate('2026-12-15')],
      legs: [{ accountId: 'a', type: 'income', amount: 1005000, date: spMidnight('2026-12-15') }],
    });

    expect(result.estimatedYield).toBe(551);
  });

  it('returns zero without rates from the anchor on', () => {
    const result = estimateSavingsYield({
      openingBalance: 1000000,
      since,
      cdiPercent: 100,
      rates: [rate('2026-12-11')],
      legs: [],
    });

    expect(result).toEqual({ estimatedYield: 0, yieldThrough: null });
  });
});
