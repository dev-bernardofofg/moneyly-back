import { SPENDING_ALERT_PERCENT } from '@core/helpers/percent.constants';
import { computeSpendingStats } from '@modules/transaction/helpers/spending-stats';

describe('computeSpendingStats', () => {
  it('has no percentage without income', () => {
    expect(computeSpendingStats(500, 0, 'alerta')).toEqual({ percentUsed: null, alert: null });
  });

  it('computes the share of the income already spent', () => {
    expect(computeSpendingStats(1000, 3000, 'alerta')).toEqual({ percentUsed: 33.33, alert: null });
  });

  it('alerts from the shared threshold on', () => {
    expect(SPENDING_ALERT_PERCENT).toBe(80);
    expect(computeSpendingStats(800, 1000, 'alerta').alert).toBe('alerta');
    expect(computeSpendingStats(799, 1000, 'alerta').alert).toBeNull();
  });

  it('does not alert for 79.996% spent, shown as 80%', () => {
    expect(computeSpendingStats(399980, 500000, 'alerta')).toEqual({
      percentUsed: 80,
      alert: null,
    });
  });

  it('alerts at exactly 80% spent', () => {
    expect(computeSpendingStats(400000, 500000, 'alerta')).toEqual({
      percentUsed: 80,
      alert: 'alerta',
    });
  });
});
