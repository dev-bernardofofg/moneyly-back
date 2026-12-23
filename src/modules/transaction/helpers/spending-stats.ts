import { PERCENT_BASE, SPENDING_ALERT_PERCENT } from '@core/helpers/percent.constants';

/** Percentual das entradas já gasto; sem entradas não há percentual. */
export const computeSpendingStats = (
  totalExpense: number,
  totalIncome: number,
  alertMsg: string
) => {
  const percentUsed =
    totalIncome > 0 ? Number(((totalExpense / totalIncome) * PERCENT_BASE).toFixed(2)) : null;
  const alert = percentUsed !== null && percentUsed >= SPENDING_ALERT_PERCENT ? alertMsg : null;
  return { percentUsed, alert };
};
