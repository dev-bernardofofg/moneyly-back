import { sumAmounts } from '@core/helpers/amount';
import { financialPeriodService } from '@modules/financial-period';
import { overtimeRepository } from '@modules/overtime/repositories/overtime.repository';
import { overtimeMonthForSalary } from '@modules/recurring-transaction/helpers/occurrences';
import type { NextPayment, SalaryPayment } from '../overview.types';

export const getWindow = async (userId: string, salaryDate?: Date) => {
  if (salaryDate) return { until: salaryDate, end: salaryDate };
  const period = await financialPeriodService.ensureCurrentPeriodExists(userId);
  // endDate é exclusivo: o primeiro dia do próximo período não entra na janela.
  const until = new Date(period.endDate);
  return { until, end: until };
};

export const getNextPayment = async (
  userId: string,
  { date, recurrence }: SalaryPayment
): Promise<NextPayment> => {
  const overtime = sumAmounts(
    await overtimeRepository.findByUserId(userId, overtimeMonthForSalary(date))
  );
  return {
    date: date.toISOString(),
    salary: recurrence.amount,
    overtime,
    total: recurrence.amount + overtime,
  };
};
