import { planSettle } from '../helpers/rebucket';
import { financialPeriodRepository } from '../repositories/financial-period.repository';

/**
 * A escrita resolve o período fora da trava. Se um fechamento, ajuste, desfazer ou extensão mudou
 * os intervalos entre a resolução e o insert, a linha ficou num período que não contém mais a data
 * dela. Rodar depois de gravar, sob a trava, devolve ela ao período certo.
 */
export const settleRows = async (userId: string, rowIds: string[]): Promise<number> => {
  if (rowIds.length === 0) return 0;
  return financialPeriodRepository.withTimelineLock(userId, async (tx) => {
    const rows = await financialPeriodRepository.findRebucketRows(tx, userId, { rowIds });
    const timeline = await financialPeriodRepository.findTimeline(userId, tx);
    const moves = planSettle(rows, timeline);
    for (const { periodId, ids } of moves) {
      await financialPeriodRepository.setTransactionsPeriod(tx, userId, ids, periodId);
    }
    return moves.reduce((total, { ids }) => total + ids.length, 0);
  });
};
