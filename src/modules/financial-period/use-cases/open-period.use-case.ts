import type { FinancialPeriod } from '@infra/db/schema.types';
import { getCurrentFinancialPeriod, legacyBoundaryOf } from '../helpers/financial-period';
import { getPeriodDays } from '../helpers/period-days';
import { effectiveEnd, pickContaining, rangesToCover } from '../helpers/timeline';
import type { DbTransaction, PeriodDays, PeriodRange } from '../financial-period.types';
import { financialPeriodRepository } from '../repositories/financial-period.repository';
import { extendOverdue } from './extend-overdue.use-case';
import { normalizeLegacyEnds } from './normalize-legacy-ends.use-case';

// Usuário sem nenhum período: o primeiro sai dos dias do perfil, com o fim exclusivo.
const seedRange = (days: PeriodDays, today: Date): PeriodRange => {
  const legacy = getCurrentFinancialPeriod(days.financialDayStart, days.financialDayEnd, today);
  const range: PeriodRange = { startDate: legacy.startDate, endDate: legacy.endDate };
  const boundary = legacyBoundaryOf(days, legacy);
  if (boundary) range.endDate = boundary;
  return range;
};

/**
 * Antes do script de migração ninguém tem período aberto. Os fins antigos viram exclusivos, e o que
 * contém hoje abre com o fim atual como data prevista.
 */
const openFirst = async (
  tx: DbTransaction,
  userId: string,
  periods: FinancialPeriod[],
  today: Date
): Promise<void> => {
  const days = await getPeriodDays(userId);
  const normalized = await normalizeLegacyEnds(tx, userId, days, periods);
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
