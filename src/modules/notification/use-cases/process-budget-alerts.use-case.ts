import { logger } from '@core/lib/logger';
import { userRepository } from '@modules/user';
import { dispatchNotification } from './dispatch-notification.use-case';
import { getBudgetProgressUseCase } from '@modules/budget';
import { financialPeriodService } from '@modules/financial-period';
import { BUDGET_ALERT_STATUS_MAP } from '../notification.constants';
import type { BudgetStatus } from '../notification.types';

export const processUserBudgetAlerts = async (userId: string): Promise<void> => {
  const period = await financialPeriodService.ensureCurrentPeriodExists(userId);
  const budgets = await getBudgetProgressUseCase(userId);

  for (const budget of budgets) {
    const status = budget.status as BudgetStatus;
    if (status === 'safe') continue;

    const map = BUDGET_ALERT_STATUS_MAP[status];
    const dedupeKey = `budget:${budget.id}:${period.id}:${status}`;

    await dispatchNotification({
      userId,
      type: 'budget_alert',
      severity: map.severity,
      title: `Orçamento de ${budget.category.name}`,
      message: `O orçamento de ${budget.category.name} ${map.label} (${budget.percentage}%).`,
      relatedId: budget.id,
      periodId: period.id,
      dedupeKey,
      isRead: false,
    });
  }
};

export const processBudgetAlerts = async (): Promise<void> => {
  const users = await userRepository.findAll();
  for (const user of users) {
    try {
      await processUserBudgetAlerts(user.id);
    } catch (error) {
      logger.error(`[notifications] failed for user ${user.id}`, error as Error);
    }
  }
};
