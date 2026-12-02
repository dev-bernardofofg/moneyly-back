import { formatPeriodLabel, getPreviousFinancialPeriods } from '@modules/financial-period';
import { recurringTransactionRepository } from '@modules/recurring-transaction/repositories/recurring-transaction.repository';
import { excludeActiveRecurring, groupSubscriptionCandidates } from '@modules/subscription';
import { transactionRepository } from '@modules/transaction';
import { buildComparison } from '../helpers/comparative-insights';
import { DASHBOARD_PREVIEW_PERIODS_COUNT } from '../overview.constants';
import type { DashboardPreviews } from '../overview.types';

/**
 * Prévia compacta de F3/F4 p/ o dashboard (F5). 1 só findAllByUserId,
 * reaproveitado pelas duas heurísticas. Sem listas completas.
 */
export const getDashboardPreviewsUseCase = async (
  userId: string,
  financialDayStart: number,
  financialDayEnd: number
): Promise<DashboardPreviews> => {
  const [transactions, activeRecurring] = await Promise.all([
    transactionRepository.findAllByUserId(userId),
    recurringTransactionRepository.findByUserId(userId),
  ]);

  const subs = excludeActiveRecurring(groupSubscriptionCandidates(transactions), activeRecurring);
  const topSub = subs[0];

  const periods = getPreviousFinancialPeriods(
    financialDayStart,
    financialDayEnd,
    DASHBOARD_PREVIEW_PERIODS_COUNT
  ).map((p) => ({
    startDate: p.startDate,
    endDate: p.endDate,
    label: formatPeriodLabel(p.startDate, p.endDate),
  }));
  const cmp = buildComparison(transactions, periods);
  let topHighlight: string | null = null;
  const firstHighlight = cmp.highlights[0];
  if (firstHighlight !== undefined) topHighlight = firstHighlight;

  return {
    subscriptions: {
      count: subs.length,
      topMonthlyCost: topSub ? topSub.monthlyCost : null,
      topTitle: topSub ? topSub.title : null,
    },
    comparison: {
      signal: cmp.totals.signal,
      deltaPct: cmp.totals.deltaPct,
      topHighlight,
    },
  };
};
