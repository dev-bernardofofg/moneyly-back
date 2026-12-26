import { financialPeriodService } from '@modules/financial-period';
import { previousEquivalentDay } from '../helpers/previous-equivalent-day';
import type { IPreviousBalance } from '../overview.types';
import { freeBalanceSnapshotRepository } from '../repositories/free-balance-snapshot.repository';

export const findPreviousBalance = async (
  userId: string,
  today: Date
): Promise<IPreviousBalance | null> => {
  const [current, previous] = await financialPeriodService.getRecentPeriods(userId, 2);
  const { from, to } = previousEquivalentDay(current!, previous!, today);
  const snapshot = await freeBalanceSnapshotRepository.findLatestBetween(userId, from, to);
  if (!snapshot) return null;

  const { day, total, confidence } = snapshot;
  return { date: day.toISOString(), total, confidence };
};
