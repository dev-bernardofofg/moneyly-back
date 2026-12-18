import { planMoves } from '../helpers/rebucket';
import type { DbTransaction, PeriodWindow } from '../financial-period.types';
import { financialPeriodRepository } from '../repositories/financial-period.repository';

/**
 * Recalcula o período das transações gravadas em `sourcePeriodIds` dentro da janela de períodos já
 * com os intervalos novos (conta pela data, cartão pelo fechamento da fatura gravada, salário pela
 * ocorrência ou pelo dia em que caiu depois dela). Roda dentro da transação de quem mudou a janela.
 */
export const rebucket = async (
  tx: DbTransaction,
  userId: string,
  sourcePeriodIds: string[],
  window: PeriodWindow[]
): Promise<number> => {
  const rows = await financialPeriodRepository.findRebucketRows(tx, userId, {
    periodIds: sourcePeriodIds,
  });
  const moves = planMoves(rows, window);
  for (const { periodId, ids } of moves) {
    await financialPeriodRepository.setTransactionsPeriod(tx, userId, ids, periodId);
  }
  return moves.reduce((total, { ids }) => total + ids.length, 0);
};
