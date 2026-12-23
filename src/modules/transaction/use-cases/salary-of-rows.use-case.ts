import { spDayString } from '@core/helpers/dates';
import type { Account } from '@infra/db/schema.types';
import { financialPeriodService } from '@modules/financial-period';
import type { PeriodRange } from '@modules/financial-period/financial-period.types';
import {
  pickSalaryRecurrence,
  salaryOccurrenceNear,
} from '@modules/recurring-transaction/helpers/salary-occurrence';
import { recurringTransactionRepository } from '@modules/recurring-transaction/repositories/recurring-transaction.repository';
import { salaryPeriodDate } from '../helpers/period-date';
import { suggestSalaryRows } from '../helpers/salary-suggestion';
import { transactionRepository } from '../repositories/transaction.repository';
import type { SalaryRowInput, SalaryRowView } from '../transaction.types';

/**
 * Entradas do extrato que podem ser o salário, com o período em que contariam. Só conta
 * corrente: salário não cai em cartão nem em caixinha.
 */
export const salaryOfPendingRows = async (
  userId: string,
  account: Pick<Account, 'type'>,
  rows: SalaryRowInput[]
): Promise<Map<string, SalaryRowView>> => {
  const views = new Map<string, SalaryRowView>();
  if (account.type !== 'checking') return views;

  const salary = pickSalaryRecurrence(await recurringTransactionRepository.findByUserId(userId));
  if (!salary) return views;

  const linked = await transactionRepository.findByRecurringTransactionId(salary.id, userId);
  const linkedOccurrences = linked.flatMap(({ date }) => {
    const occurrence = salaryOccurrenceNear(salary, date);
    return occurrence ? [occurrence] : [];
  });

  const dateById = new Map(rows.map(({ externalId, date }) => [externalId, date]));
  const periodByDay = new Map<string, PeriodRange>();
  for (const [externalId, { occurrenceDate, suggested }] of suggestSalaryRows(
    rows,
    salary,
    linkedOccurrences
  )) {
    // A mesma data que a importação usa: salário atrasado conta no dia em que caiu.
    const periodDate = salaryPeriodDate(salary, dateById.get(externalId)!);
    const day = spDayString(periodDate);
    let period = periodByDay.get(day);
    if (!period) {
      // Só leitura: a prévia pode ser cancelada e não deixa períodos criados para trás.
      period = await financialPeriodService.findPeriodRangeForDate(userId, periodDate);
      periodByDay.set(day, period);
    }
    views.set(externalId, {
      suggested,
      salaryOf: {
        recurringTransactionId: salary.id,
        occurrenceDate,
        periodStart: period.startDate,
        periodEnd: period.endDate,
      },
    });
  }
  return views;
};
