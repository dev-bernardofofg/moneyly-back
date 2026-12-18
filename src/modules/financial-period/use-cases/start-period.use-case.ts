import { periodStateOf } from '../helpers/financial-period';
import { referenceDateOf } from '../helpers/rebucket';
import { planStart } from '../helpers/reshape';
import type { DbTransaction, PeriodState, StartPeriodInput } from '../financial-period.types';
import { financialPeriodRepository } from '../repositories/financial-period.repository';
import { reshapeTimeline } from './reshape-timeline.use-case';

/**
 * Define o período atual informado pelo usuário e recoloca todas as linhas. Roda dentro da
 * transação travada de quem chamou: não abre período por fora, que travaria de novo.
 */
export const startPeriod = async (
  tx: DbTransaction,
  userId: string,
  input: StartPeriodInput,
  today: Date
): Promise<PeriodState> => {
  const timeline = await financialPeriodRepository.findTimeline(userId, tx);
  const rows = await financialPeriodRepository.findRebucketRows(tx, userId, {
    periodIds: timeline.map(({ id }) => id),
  });
  const edit = planStart(timeline, rows.map(referenceDateOf), input, today);
  const planned = await reshapeTimeline(tx, userId, timeline, edit);
  const open = planned.find(({ expectedEnd }) => expectedEnd)!;
  return periodStateOf(open, today);
};
