import { recurringTransactionRepository } from '@modules/recurring-transaction/repositories/recurring-transaction.repository';
import { excludeActiveRecurring, groupSubscriptionCandidates } from '@modules/subscription';
import { transactionRepository } from '@modules/transaction';
import { topHighlightOf } from '../helpers/comparative-insights';
import type { DashboardPreviews } from '../overview.types';
import { getFinancialInsightsUseCase } from './get-financial-insights.use-case';

/**
 * Prévia compacta de F3/F4 p/ o dashboard (F5). A comparação vem dos insights (por periodId, com
 * estorno e fatura não lançada) para a prévia nunca contradizer a página de insights.
 */
export const getDashboardPreviewsUseCase = async (userId: string): Promise<DashboardPreviews> => {
  const [transactions, activeRecurring, insights] = await Promise.all([
    transactionRepository.findAllByUserId(userId),
    recurringTransactionRepository.findByUserId(userId),
    getFinancialInsightsUseCase(userId),
  ]);

  const subs = excludeActiveRecurring(groupSubscriptionCandidates(transactions), activeRecurring);
  const topSub = subs[0];

  return {
    subscriptions: {
      count: subs.length,
      topMonthlyCost: topSub ? topSub.monthlyCost : null,
      topTitle: topSub ? topSub.title : null,
    },
    comparison: {
      signal: insights.spending.signal,
      deltaPct: insights.spending.deltaPct,
      topHighlight: topHighlightOf(insights.categories),
    },
  };
};
