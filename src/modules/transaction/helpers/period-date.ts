import type { Account } from '@infra/db/schema.types';
import { billDueDateFor, closingDateOf } from '@modules/account/helpers/billing-date';
import { salaryOccurrenceNear } from '@modules/recurring-transaction/helpers/salary-occurrence';
import type { SalaryRecurrenceDay } from '../transaction.types';

// Salário pela ocorrência que ele paga (o Pix cai antes da virada do período); atrasado, pelo dia
// em que caiu, para entrar no período aberto a partir dele.
export const salaryPeriodDate = (salary: SalaryRecurrenceDay, date: Date): Date => {
  const occurrence = salaryOccurrenceNear(salary, date);
  if (!occurrence || date > occurrence) return date;
  return occurrence;
};

// Data que decide o período: no cartão, o fechamento da fatura; no salário, salaryPeriodDate; no
// resto, a própria data.
export const periodDateFor = (
  account: Pick<Account, 'type' | 'closingDay' | 'dueDay'>,
  date: Date,
  salary: SalaryRecurrenceDay | null
): Date => {
  if (account.type === 'credit_card') {
    const due = billDueDateFor(account, date);
    if (!due) return date;
    return closingDateOf(due, account.closingDay!, account.dueDay!);
  }
  if (!salary) return date;
  return salaryPeriodDate(salary, date);
};
