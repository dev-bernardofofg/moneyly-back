import { spDayString } from '@core/helpers/dates';
import type { Account } from '@infra/db/schema.types';
import { financialPeriodService } from '@modules/financial-period';
import { billDueDateFor, moveToDueDay } from '@modules/account/helpers/billing-date';
import { transactionRepository } from '@modules/transaction/repositories/transaction.repository';
import type { BillingDayGroup } from '../account-management.types';

// Fechamento/vencimento mudou: a compra segue na fatura do mesmo mês, no dia novo do cartão.
export const reassignBillingPeriods = async (userId: string, account: Account) => {
  const rows = await transactionRepository.findDatesByAccountId(userId, account.id);
  const idsByBilling = new Map<string, BillingDayGroup>();
  for (const { id, date, billDueDate } of rows) {
    let due: Date | null;
    if (billDueDate && account.dueDay) due = moveToDueDay(billDueDate, account.dueDay);
    else due = billDueDateFor(account, date);
    let periodDate = date;
    if (due) periodDate = due;
    // Linha sem fatura não se junta à que tem, mesmo caindo no mesmo dia.
    const key = `${spDayString(periodDate)}:${Boolean(due)}`;
    let group = idsByBilling.get(key);
    if (!group) group = { date: periodDate, billDueDate: due, ids: [] };
    group.ids.push(id);
    idsByBilling.set(key, group);
  }
  for (const { date, billDueDate, ids } of idsByBilling.values()) {
    const periodId = await financialPeriodService.findOrCreatePeriodForDate(userId, date);
    await transactionRepository.setBilling(userId, ids, { periodId, billDueDate });
  }
};
