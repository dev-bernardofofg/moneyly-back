import { parseTransactionDate } from '@core/helpers/dates';
import { logger } from '@core/lib/logger';
import type { FinancialPeriod } from '@infra/db/schema.types';
import { periodLabelOf } from './helpers/financial-period';
import {
  containing,
  isOverdue,
  periodsBefore,
  pickContaining,
  rangesToCover,
} from './helpers/timeline';
import { financialPeriodRepository } from './repositories/financial-period.repository';
import { DEFAULT_NEXT_PERIODS, MAX_NEXT_PERIODS } from './financial-period.constants';
import type {
  ClosePeriodInput,
  ClosePeriodResult,
  PeriodRange,
  PeriodState,
} from './financial-period.types';
import { adjustExpectedEnd } from './use-cases/adjust-expected-end.use-case';
import { closePeriod } from './use-cases/close-period.use-case';
import { openPeriod } from './use-cases/open-period.use-case';
import { reopenPeriod } from './use-cases/reopen-period.use-case';
import { settleRows } from './use-cases/settle-rows.use-case';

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

  /** Intervalo que `findOrCreatePeriodRowForDate` devolveria, sem gravar o que faltar: serve a leituras. */
  async findPeriodRangeForDate(userId: string, date: Date): Promise<PeriodRange> {
    await this.ensureCurrentPeriodExists(userId);
    const periods = await financialPeriodRepository.findTimeline(userId);
    const found = pickContaining(periods, date);
    if (found) return { startDate: found.startDate, endDate: found.endDate };
    return containing(rangesToCover(periods, date), date)!;
  },

  async getUserPeriods(userId: string) {
    const open = await this.ensureCurrentPeriodExists(userId);
    const stored = await financialPeriodRepository.findAllByUserWithTransactionCount(userId);
    const today = parseTransactionDate();
    return stored.map((p) => ({
      id: p.id,
      startDate: p.startDate,
      endDate: p.endDate,
      label: periodLabelOf(p),
      transactionCount: p.transactionCount,
      isStored: true,
      isCurrent: p.id === open.id,
      isOpen: p.expectedEnd !== null,
      expectedEnd: p.expectedEnd,
      isOverdue: isOverdue(p.expectedEnd, today),
    }));
  },

  /** Último dia inclusivo; `expectedEnd` exclusivo, como `endDate`. */
  async closePeriod(userId: string, input: ClosePeriodInput): Promise<ClosePeriodResult> {
    return closePeriod(userId, input, parseTransactionDate());
  },

  async adjustExpectedEnd(userId: string, expectedEnd: Date): Promise<PeriodState> {
    return adjustExpectedEnd(userId, expectedEnd, parseTransactionDate());
  },

  async reopenPeriod(userId: string): Promise<PeriodState> {
    return reopenPeriod(userId, parseTransactionDate());
  },

  /** Depois de gravar linhas com período resolvido fora da trava. Falha só fica no log. */
  async settleRows(userId: string, rowIds: string[]): Promise<void> {
    try {
      await settleRows(userId, rowIds);
    } catch (error) {
      logger.error('[financial-period] settle rows failed', error as Error);
    }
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

  /** O aberto e os seguintes, até somar `numberOfPeriods`, limitado a `MAX_NEXT_PERIODS`. */
  async createNextPeriods(
    userId: string,
    numberOfPeriods: number = DEFAULT_NEXT_PERIODS
  ): Promise<FinancialPeriod[]> {
    const target = Math.min(numberOfPeriods, MAX_NEXT_PERIODS);
    let current = await this.ensureCurrentPeriodExists(userId);
    const periods: FinancialPeriod[] = [current];
    while (periods.length < target) {
      current = await this.findOrCreatePeriodRowForDate(userId, current.endDate);
      periods.push(current);
    }
    return periods;
  },
};
