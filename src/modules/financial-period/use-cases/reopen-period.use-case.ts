import { BadRequestError } from '@core/errors';
import { periodStateOf } from '../helpers/financial-period';
import { planReopen } from '../helpers/reshape';
import type { PeriodState } from '../financial-period.types';
import { financialPeriodRepository } from '../repositories/financial-period.repository';
import { openPeriod } from './open-period.use-case';
import { readOpenTimeline, reshapeTimeline } from './reshape-timeline.use-case';

/** Desfaz o último fechamento: o período anterior volta a ser o aberto, com a prevista que tinha. */
export const reopenPeriod = async (userId: string, today: Date): Promise<PeriodState> => {
  await openPeriod(userId, today);
  return financialPeriodRepository.withTimelineLock(userId, async (tx) => {
    const { timeline, open } = await readOpenTimeline(tx, userId, today);
    const edit = planReopen(timeline, open, today);
    if (!edit) throw new BadRequestError('Não há fechamento para desfazer');

    const [reopened] = await reshapeTimeline(tx, userId, timeline, edit);
    return periodStateOf(reopened!, today);
  });
};
