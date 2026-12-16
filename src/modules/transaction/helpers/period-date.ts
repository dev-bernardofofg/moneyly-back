import type { Account } from '@infra/db/schema.types';
import { billDueDateFor, closingDateOf } from '@modules/account/helpers/billing-date';
import { salaryOccurrenceNear } from '@modules/recurring-transaction/helpers/salary-occurrence';
import type { SalaryRecurrenceDay } from '../transaction.types';

// Data que decide o período: no cartão, o fechamento da fatura; no salário, a ocorrência que ele
// paga (o Pix cai antes da virada do período); no resto, a própria data.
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
  return salaryOccurrenceNear(salary, date) || date;
};
