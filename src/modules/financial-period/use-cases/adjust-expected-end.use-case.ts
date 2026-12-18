import { BadRequestError } from '@core/errors';
import { periodStateOf } from '../helpers/financial-period';
import { planAdjust } from '../helpers/reshape';
import type { PeriodState } from '../financial-period.types';
import { financialPeriodRepository } from '../repositories/financial-period.repository';
import { openPeriod } from './open-period.use-case';
import { readOpenTimeline, reshapeTimeline } from './reshape-timeline.use-case';

/** Muda a data prevista (exclusiva) do aberto sem fechar; os futuros seguem a nova data. */
export const adjustExpectedEnd = async (
  userId: string,
  expectedEnd: Date,
  today: Date
): Promise<PeriodState> => {
  await openPeriod(userId, today);
  return financialPeriodRepository.withTimelineLock(userId, async (tx) => {
    const { timeline, open } = await readOpenTimeline(tx, userId, today);
    if (expectedEnd <= open.startDate) {
      throw new BadRequestError('A data prevista deve ser depois do início do período');
    }

    const edit = planAdjust(timeline, open, expectedEnd, today);
    const [adjusted] = await reshapeTimeline(tx, userId, timeline, edit);
    return periodStateOf(adjusted!, today);
  });
};
