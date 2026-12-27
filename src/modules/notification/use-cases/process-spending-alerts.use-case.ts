import { PERCENT_BASE } from '@core/helpers/percent.constants';
import { logger } from '@core/lib/logger';
import { findCardIds } from '@modules/account';
import { getBudgetStatus } from '@modules/budget';
import { expectedIncomeForPeriod } from '@modules/period-projection';
import { flowTotals } from '@modules/transaction/helpers/flow-totals';
import { transactionRepository } from '@modules/transaction/repositories/transaction.repository';
import { cardUnposted } from '@modules/transaction/use-cases/card-unposted.use-case';
import { userRepository } from '@modules/user';
import { notificationRepository } from '../repositories/notification.repository';
import { spendingDedupeKey, statusesAbove } from '../helpers/spending-alerts';
import { PERCENT_ROUNDING_FACTOR, SPENDING_ALERT_STATUS_MAP } from '../notification.constants';
import type { SpendingStatus } from '../notification.types';
import { dispatchNotification } from './dispatch-notification.use-case';

/**
 * Sincroniza alertas de gasto do período:
 * - remove statuses que não valem mais (ex.: delete de despesa)
 * - cria o alerta do status atual se ≥75%
 */
export const processUserSpendingAlert = async (
  userId: string,
  periodId?: string
): Promise<void> => {
  const user = await userRepository.findById(userId);
  if (!user) return;

  const expected = await expectedIncomeForPeriod(userId, periodId);
  const { period } = expected;
  const monthlyIncome = expected.income;
  if (monthlyIncome <= 0) return;

  const [transactions, unposted, cardIds] = await Promise.all([
    transactionRepository.findByPeriodId(userId, period.id),
    cardUnposted(userId, period),
    findCardIds(userId),
  ]);
  const { expense: totalExpense } = flowTotals([...transactions, ...unposted], cardIds);

  const percentage =
    Math.round((totalExpense / monthlyIncome) * PERCENT_ROUNDING_FACTOR) / PERCENT_BASE;
  const exactPercentage = (totalExpense / monthlyIncome) * PERCENT_BASE;
  const status = getBudgetStatus(exactPercentage) as SpendingStatus;

  const staleKeys = statusesAbove(status).map((s) => spendingDedupeKey(userId, period.id, s));
  if (staleKeys.length > 0) {
    await notificationRepository.deleteByDedupeKeys(staleKeys);
  }

  if (status === 'safe') return;

  const map = SPENDING_ALERT_STATUS_MAP[status];
  await dispatchNotification({
    userId,
    type: 'spending_alert',
    severity: map.severity,
    title: 'Gasto do período',
    message: `Você já usou ${percentage}% da renda deste período (${map.label}).`,
    relatedId: null,
    periodId: period.id,
    dedupeKey: spendingDedupeKey(userId, period.id, status),
    isRead: false,
  });
};

export const processSpendingAlerts = async (): Promise<void> => {
  const users = await userRepository.findAll();
  for (const user of users) {
    try {
      await processUserSpendingAlert(user.id);
    } catch (error) {
      logger.error(`[notifications] spending alert failed for user ${user.id}`, error as Error);
    }
  }
};
