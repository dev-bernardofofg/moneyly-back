import type { FinancialPeriod } from '@infra/db/schema.types';
import {
  generatesPeriod,
  getCurrentFinancialPeriod,
  legacyBoundaryOf,
} from '../helpers/financial-period';
import { getPeriodDays } from '../helpers/period-days';
import { effectiveEnd, pickContaining, rangesToCover } from '../helpers/timeline';
import type { DbTransaction, PeriodDays, PeriodRange } from '../financial-period.types';
import { financialPeriodRepository } from '../repositories/financial-period.repository';
import { extendOverdue } from './extend-overdue.use-case';

// Usuário sem nenhum período: o primeiro sai dos dias do perfil, com o fim exclusivo.
const seedRange = (days: PeriodDays, today: Date): PeriodRange => {
  const legacy = getCurrentFinancialPeriod(days.financialDayStart, days.financialDayEnd, today);
  const range: PeriodRange = { startDate: legacy.startDate, endDate: legacy.endDate };
  const boundary = legacyBoundaryOf(days, legacy);
  if (boundary) range.endDate = boundary;
  return range;
};

/**
 * Antes do script de migração ninguém tem período aberto. Os períodos que a regra antiga gravou com
 * os dias atuais passam a ter o fim exclusivo (com 5 a 5 já têm), e o que contém hoje abre com o
 * fim atual como data prevista.
 */
const openFirst = async (
  tx: DbTransaction,
  userId: string,
  periods: FinancialPeriod[],
  today: Date
): Promise<void> => {
  const days = await getPeriodDays(userId);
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

  const normalized = await financialPeriodRepository.findTimeline(userId, tx);
  let current = pickContaining(normalized, today);
  if (!current) {
    let ranges = rangesToCover(normalized, today);
    if (normalized.length === 0) ranges = [seedRange(days, today)];
    const created = await financialPeriodRepository.insertPeriods(tx, userId, ranges);
    current = pickContaining(created, today)!;
  }
  await financialPeriodRepository.markOpen(tx, userId, current.id, current.endDate);
};

/** O período aberto, criado no primeiro acesso e estendido quando a data prevista venceu. */
export const openPeriod = async (userId: string, today: Date): Promise<FinancialPeriod> => {
  const open = await financialPeriodRepository.findOpen(userId);
  if (open && open.endDate >= effectiveEnd(open.expectedEnd!, today)) return open;

  return financialPeriodRepository.withTimelineLock(userId, async (tx) => {
    // Outra requisição pode ter aberto ou estendido enquanto esta esperava a trava.
    const periods = await financialPeriodRepository.findTimeline(userId, tx);
    if (!periods.some((period) => period.expectedEnd)) await openFirst(tx, userId, periods, today);
    await extendOverdue(tx, userId, today);
    const timeline = await financialPeriodRepository.findTimeline(userId, tx);
    return timeline.filter((period) => period.expectedEnd).pop()!;
  });
};
