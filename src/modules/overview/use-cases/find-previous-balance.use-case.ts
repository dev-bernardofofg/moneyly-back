import { logger } from '@core/lib/logger';
import { financialPeriodService } from '@modules/financial-period';
import { previousEquivalentDay } from '../helpers/previous-equivalent-day';
import type { IPreviousBalance } from '../overview.types';
import { freeBalanceSnapshotRepository } from '../repositories/free-balance-snapshot.repository';

export const findPreviousBalance = async (
  userId: string,
  today: Date
): Promise<IPreviousBalance | null> => {
  // Só compara: a falha não pode derrubar o forecast nem o registro diário, que passam por aqui.
  try {
    const [current, previous] = await financialPeriodService.getRecentPeriods(userId, 2);
    const { from, to } = previousEquivalentDay(current!, previous!, today);
    const snapshot = await freeBalanceSnapshotRepository.findLatestBetween(userId, from, to);
    if (!snapshot) return null;

    const { day, total, confidence } = snapshot;
    return { date: day.toISOString(), total, confidence };
  } catch (error) {
    logger.error(`[overview] previous free balance failed for user ${userId}`, error as Error);
    return null;
  }
};
