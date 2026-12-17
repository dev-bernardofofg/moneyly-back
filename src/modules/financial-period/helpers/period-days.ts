import { NotFoundError } from '@core/errors';
import {
  DEFAULT_FINANCIAL_DAY_END,
  DEFAULT_FINANCIAL_DAY_START,
} from '../financial-period.constants';
import type { PeriodDays } from '../financial-period.types';
import { financialPeriodRepository } from '../repositories/financial-period.repository';

export async function getPeriodDays(userId: string): Promise<PeriodDays> {
  const days = await financialPeriodRepository.findUserPeriodDays(userId);
  if (!days) throw new NotFoundError('Usuário não encontrado');
  const periodDays: PeriodDays = {
    financialDayStart: DEFAULT_FINANCIAL_DAY_START,
    financialDayEnd: DEFAULT_FINANCIAL_DAY_END,
  };
  if (days.financialDayStart) periodDays.financialDayStart = days.financialDayStart;
  if (days.financialDayEnd) periodDays.financialDayEnd = days.financialDayEnd;
  return periodDays;
}
