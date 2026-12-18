import type { FinancialPeriod } from '@infra/db/schema.types';
import { generatesPeriod, legacyBoundaryOf } from '../helpers/financial-period';
import type { DbTransaction, PeriodDays } from '../financial-period.types';
import { financialPeriodRepository } from '../repositories/financial-period.repository';

/**
 * Os períodos que a regra antiga gravou com os dias atuais passam a ter o fim exclusivo (com 5 a 5
 * já têm). Só vale enquanto ninguém está aberto. Devolve a linha do tempo relida.
 */
export const normalizeLegacyEnds = async (
  tx: DbTransaction,
  userId: string,
  days: PeriodDays,
  periods: FinancialPeriod[]
): Promise<FinancialPeriod[]> => {
  for (const period of periods) {
    if (!generatesPeriod(days, period)) continue;
    const endDate = legacyBoundaryOf(days, period);
    if (!endDate || endDate.getTime() === period.endDate.getTime()) continue;
    // Esticar o fim por cima do início de outro período (dias antigos) criaria sobreposição.
    const taken = periods.some(
      (other) =>
        other !== period &&
        ((other.startDate.getTime() === period.startDate.getTime() &&
          other.endDate.getTime() === endDate.getTime()) ||
          (other.startDate >= period.endDate && other.startDate < endDate))
    );
    if (taken) continue;
    await financialPeriodRepository.setRange(tx, userId, {
      id: period.id,
      startDate: period.startDate,
      endDate,
    });
  }

  return financialPeriodRepository.findTimeline(userId, tx);
};
