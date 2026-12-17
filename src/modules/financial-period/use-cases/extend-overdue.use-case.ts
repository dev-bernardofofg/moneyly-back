import { planExtension } from '../helpers/timeline';
import type { DbTransaction } from '../financial-period.types';
import { financialPeriodRepository } from '../repositories/financial-period.repository';
import { rebucket } from './rebucket.use-case';

/**
 * Data prevista vencida sem fechar: o aberto vai até amanhã e traz as linhas dos futuros que
 * passaram a caber. Idempotente: no mesmo dia a segunda chamada não acha o que mover.
 */
export const extendOverdue = async (
  tx: DbTransaction,
  userId: string,
  today: Date
): Promise<boolean> => {
  const periods = await financialPeriodRepository.findTimeline(userId, tx);
  const plan = planExtension(periods, today);
  if (!plan) return false;

  const { open, absorbedIds, clipped } = plan;
  await financialPeriodRepository.setRange(tx, userId, open);
  for (const future of clipped) await financialPeriodRepository.setRange(tx, userId, future);
  await rebucket(tx, userId, [...absorbedIds, ...clipped.map(({ id }) => id)], [open, ...clipped]);
  await financialPeriodRepository.moveNotifications(tx, userId, absorbedIds, open.id);
  const deleted = await financialPeriodRepository.deleteEmptyPeriods(tx, userId, absorbedIds);
  if (deleted !== absorbedIds.length) {
    throw new Error('Período futuro ainda em uso: a extensão foi desfeita');
  }
  return true;
};
