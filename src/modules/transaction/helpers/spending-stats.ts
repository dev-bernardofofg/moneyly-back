import { PERCENT_BASE, SPENDING_ALERT_PERCENT } from '@core/helpers/percent.constants';

/** Percentual das entradas já gasto; sem entradas não há percentual. */
export const computeSpendingStats = (
  totalExpense: number,
  totalIncome: number,
  alertMsg: string
) => {
  if (!totalIncome || totalIncome <= 0) return { percentUsed: null, alert: null };

  const exactPercentUsed = (totalExpense / totalIncome) * PERCENT_BASE;
  let alert: string | null = null;
  if (exactPercentUsed >= SPENDING_ALERT_PERCENT) alert = alertMsg;
  return { percentUsed: Number(exactPercentUsed.toFixed(2)), alert };
};
