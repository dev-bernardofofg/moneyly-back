import type { FinancialPeriod } from '@infra/db/schema.types';
import {
  formatPeriodLabel,
  getCurrentFinancialPeriod,
  getFinancialPeriodForMonth,
} from './helpers/financial-period';
import { spMidnightOf, spParts } from '@core/helpers/dates';
import { financialPeriodRepository } from './repositories/financial-period.repository';
import { getPeriodDays } from './helpers/period-days';
import {
  DEFAULT_FINANCIAL_DAY_END,
  DEFAULT_FINANCIAL_DAY_START,
  DEFAULT_NEXT_PERIODS,
  MID_MONTH_ANCHOR_DAY,
} from './financial-period.constants';

export const financialPeriodService = {
  async ensureCurrentPeriodExists(userId: string): Promise<FinancialPeriod> {
    const days = await getPeriodDays(userId);
    const currentPeriod = getCurrentFinancialPeriod(
      days.financialDayStart || DEFAULT_FINANCIAL_DAY_START,
      days.financialDayEnd || DEFAULT_FINANCIAL_DAY_END
    );
    return financialPeriodRepository.findOrCreatePeriod(
      userId,
      currentPeriod.startDate,
      currentPeriod.endDate
    );
  },

  async createPeriodForMonth(
    userId: string,
    year: number,
    month: number
  ): Promise<FinancialPeriod> {
    const days = await getPeriodDays(userId);
    const period = getFinancialPeriodForMonth(
      days.financialDayStart || DEFAULT_FINANCIAL_DAY_START,
      days.financialDayEnd || DEFAULT_FINANCIAL_DAY_END,
      year,
      month
    );
    return financialPeriodRepository.create({
      userId,
      startDate: period.startDate,
      endDate: period.endDate,
      isActive: true,
    });
  },

  async findOrCreatePeriodForDate(userId: string, date: Date): Promise<string> {
    const stored = await this.findOrCreatePeriodRowForDate(userId, date);
    return stored.id;
  },

  async findOrCreatePeriodRowForDate(userId: string, date: Date): Promise<FinancialPeriod> {
    const days = await getPeriodDays(userId);
    // getCurrentFinancialPeriod extrai o dia SP do instante internamente.
    const period = getCurrentFinancialPeriod(
      days.financialDayStart == null ? DEFAULT_FINANCIAL_DAY_START : days.financialDayStart,
      days.financialDayEnd == null ? DEFAULT_FINANCIAL_DAY_END : days.financialDayEnd,
      date
    );
    const stored = await financialPeriodRepository.findOrCreatePeriod(
      userId,
      period.startDate,
      period.endDate
    );
    return stored;
  },

  async getUserPeriods(userId: string) {
    const stored = await financialPeriodRepository.findAllByUserWithTransactionCount(userId);
    const now = new Date();
    return stored.map((p) => ({
      id: p.id,
      startDate: p.startDate,
      endDate: p.endDate,
      label: formatPeriodLabel(p.startDate, p.endDate),
      transactionCount: p.transactionCount,
      isStored: true,
      isCurrent: now >= p.startDate && now <= p.endDate,
    }));
  },

  async getPeriodById(periodId: string, userId: string) {
    return financialPeriodRepository.findById(periodId, userId);
  },

  async createNextPeriods(
    userId: string,
    numberOfPeriods: number = DEFAULT_NEXT_PERIODS
  ): Promise<FinancialPeriod[]> {
    const days = await getPeriodDays(userId);
    const periods: FinancialPeriod[] = [];
    const { year, month } = spParts(new Date());

    for (let i = 0; i < numberOfPeriods; i++) {
      // Âncora no dia 15 do mês alvo: imune a overflow de fim de mês.
      const futureDate = spMidnightOf(year, month + i, MID_MONTH_ANCHOR_DAY);
      const period = getCurrentFinancialPeriod(
        days.financialDayStart || DEFAULT_FINANCIAL_DAY_START,
        days.financialDayEnd || DEFAULT_FINANCIAL_DAY_END,
        futureDate
      );
      const created = await financialPeriodRepository.findOrCreatePeriod(
        userId,
        period.startDate,
        period.endDate
      );
      periods.push(created);
    }

    return periods;
  },
};
