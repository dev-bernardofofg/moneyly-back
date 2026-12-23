import { subHours } from 'date-fns';
import { logger } from '@core/lib/logger';
import { RECONCILE_WINDOW_HOURS } from '../financial-period.constants';
import { financialPeriodRepository } from '../repositories/financial-period.repository';
import { settleRows } from './settle-rows.use-case';

/**
 * Repara o período das linhas gravadas há pouco, para quando o ajuste feito logo depois da escrita
 * falhou. Linha antiga fica de fora: a regra atual da recorrência mudaria o período dela.
 */
export const reconcileRowPeriods = async (now: Date | number = Date.now()): Promise<number> => {
  const rows = await financialPeriodRepository.findRowsWrittenSince(
    subHours(now, RECONCILE_WINDOW_HOURS)
  );
  const rowIdsByUser = new Map<string, string[]>();
  for (const { id, userId } of rows) {
    let ids = rowIdsByUser.get(userId);
    if (!ids) ids = [];
    ids.push(id);
    rowIdsByUser.set(userId, ids);
  }

  let moved = 0;
  let failures = 0;
  for (const [userId, rowIds] of rowIdsByUser) {
    try {
      moved += await settleRows(userId, rowIds);
    } catch (error) {
      failures += 1;
      logger.error('[financial-period] reconcile failed', error as Error);
    }
  }
  if (failures > 0) throw new Error(`Falha ao reconciliar o período de ${failures} usuário(s)`);
  return moved;
};
