import { BadRequestError } from '@core/errors';
import { periodStateOf } from '../helpers/financial-period';
import { planClose } from '../helpers/reshape';
import { nextDay } from '../helpers/timeline';
import type { ClosePeriodInput, ClosePeriodResult } from '../financial-period.types';
import { financialPeriodRepository } from '../repositories/financial-period.repository';
import { openPeriod } from './open-period.use-case';
import { readOpenTimeline, reshapeTimeline } from './reshape-timeline.use-case';

/**
 * Fecha o aberto no último dia informado: o seguinte começa no dia depois e termina na data
 * prevista (exclusiva). Guarda a prevista anterior para o desfazer.
 */
export const closePeriod = async (
  userId: string,
  input: ClosePeriodInput,
  today: Date
): Promise<ClosePeriodResult> => {
  await openPeriod(userId, today);
  return financialPeriodRepository.withTimelineLock(userId, async (tx) => {
    const { timeline, open } = await readOpenTimeline(tx, userId, today);
    if (input.lastDay < open.startDate) {
      throw new BadRequestError('O último dia não pode ser antes do início do período');
    }
    if (input.lastDay > today) {
      throw new BadRequestError('O último dia não pode ser depois de hoje');
    }
    if (input.expectedEnd <= nextDay(input.lastDay)) {
      throw new BadRequestError('A data prevista deve ser depois do início do novo período');
    }

    const edit = planClose(timeline, open, input, today);
    const [closed, next] = await reshapeTimeline(tx, userId, timeline, edit);
    return { closed: periodStateOf(closed!, today), open: periodStateOf(next!, today) };
  });
};
