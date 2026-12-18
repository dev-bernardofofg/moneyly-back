import { periodStateOf } from '../helpers/financial-period';
import { getPeriodDays } from '../helpers/period-days';
import { referenceDateOf } from '../helpers/rebucket';
import { planStart } from '../helpers/reshape';
import { openOf } from '../helpers/timeline';
import type { DbTransaction, PeriodState, StartPeriodInput } from '../financial-period.types';
import { financialPeriodRepository } from '../repositories/financial-period.repository';
import { normalizeLegacyEnds } from './normalize-legacy-ends.use-case';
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
  let timeline = await financialPeriodRepository.findTimeline(userId, tx);
  // Gravada a data prevista, o primeiro uso não roda mais: fim antigo ficaria com buraco para sempre.
  if (timeline.length > 0 && !openOf(timeline)) {
    const days = await getPeriodDays(userId);
    timeline = await normalizeLegacyEnds(tx, userId, days, timeline);
  }
  const rows = await financialPeriodRepository.findRebucketRows(tx, userId, {
    periodIds: timeline.map(({ id }) => id),
  });
  const edit = planStart(timeline, rows.map(referenceDateOf), input, today);
  const planned = await reshapeTimeline(tx, userId, timeline, edit);
  const open = planned.find(({ expectedEnd }) => expectedEnd)!;
  return periodStateOf(open, today);
};
