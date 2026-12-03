import { ALERT_STATUSES } from '../notification.constants';
import type { AlertStatus, SpendingStatus } from '../notification.types';

/** Statuses estritamente acima do atual — devem ser removidos se o gasto cair. */
export const statusesAbove = (status: SpendingStatus): AlertStatus[] => {
  const rank = status === 'safe' ? -1 : ALERT_STATUSES.indexOf(status);
  return ALERT_STATUSES.filter((_, index) => index > rank);
};

export const spendingDedupeKey = (userId: string, periodId: string, status: string) =>
  `spending:${userId}:${periodId}:${status}`;
