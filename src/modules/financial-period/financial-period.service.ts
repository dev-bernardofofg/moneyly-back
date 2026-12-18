import { parseTransactionDate } from '@core/helpers/dates';
import type { FinancialPeriod } from '@infra/db/schema.types';
import { periodLabelOf } from './helpers/financial-period';
import { periodsBefore, pickContaining, rangesToCover } from './helpers/timeline';
import { financialPeriodRepository } from './repositories/financial-period.repository';
import { DEFAULT_NEXT_PERIODS } from './financial-period.constants';
import type { PeriodRange } from './financial-period.types';
import { openPeriod } from './use-cases/open-period.use-case';

export const financialPeriodService = {
  /** O período atual é o aberto, já estendido quando a data prevista venceu. */
  async ensureCurrentPeriodExists(userId: string): Promise<FinancialPeriod> {
    return openPeriod(userId, parseTransactionDate());
  },

  async findOrCreatePeriodForDate(userId: string, date: Date): Promise<string> {
    const stored = await this.findOrCreatePeriodRowForDate(userId, date);
    return stored.id;
  },

  /** Período cujo intervalo contém a data; buraco, antes do primeiro ou depois do último é criado. */
  async findOrCreatePeriodRowForDate(userId: string, date: Date): Promise<FinancialPeriod> {
    // Estender antes: com a prevista vencida, o dia de hoje é do aberto e não de um futuro.
    await this.ensureCurrentPeriodExists(userId);
    const found = pickContaining(await financialPeriodRepository.findTimeline(userId), date);
    if (found) return found;

    return financialPeriodRepository.withTimelineLock(userId, async (tx) => {
      const periods = await financialPeriodRepository.findTimeline(userId, tx);
      const existing = pickContaining(periods, date);
      if (existing) return existing;
      const created = await financialPeriodRepository.insertPeriods(
        tx,
        userId,
        rangesToCover(periods, date)
      );
      return pickContaining(created, date)!;
    });
  },

  async getUserPeriods(userId: string) {
    const open = await this.ensureCurrentPeriodExists(userId);
    const stored = await financialPeriodRepository.findAllByUserWithTransactionCount(userId);
    return stored.map((p) => ({
      id: p.id,
      startDate: p.startDate,
      endDate: p.endDate,
      label: periodLabelOf(p),
      transactionCount: p.transactionCount,
      isStored: true,
      isCurrent: p.id === open.id,
    }));
  },

  async getPeriodById(periodId: string, userId: string) {
    return financialPeriodRepository.findById(periodId, userId);
  },

  /** O aberto e os anteriores a ele; mês sem período gravado entra calculado, sem gravar. */
  async getRecentPeriods(userId: string, count: number): Promise<PeriodRange[]> {
    const open = await this.ensureCurrentPeriodExists(userId);
    const periods = await financialPeriodRepository.findTimeline(userId);
    return periodsBefore(periods, open, count);
  },

  /** O aberto e os seguintes, até somar `numberOfPeriods`. */
  async createNextPeriods(
    userId: string,
    numberOfPeriods: number = DEFAULT_NEXT_PERIODS
  ): Promise<FinancialPeriod[]> {
    let current = await this.ensureCurrentPeriodExists(userId);
    const periods: FinancialPeriod[] = [current];
    while (periods.length < numberOfPeriods) {
      current = await this.findOrCreatePeriodRowForDate(userId, current.endDate);
      periods.push(current);
    }
    return periods;
  },
};
