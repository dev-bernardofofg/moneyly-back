import { spDayString } from '@core/helpers/dates';
import type { Account } from '@infra/db/schema.types';
import { financialPeriodService } from '@modules/financial-period';
import {
  billDueDateFor,
  closingDateOf,
  rebilledDueDate,
} from '@modules/account/helpers/billing-date';
import { transactionRepository } from '@modules/transaction/repositories/transaction.repository';
import type { BillingDayGroup } from '../account-management.types';

// Fechamento/vencimento mudou: a compra gravada segue na fatura que fecha no mesmo mês.
export const reassignBillingPeriods = async (
  userId: string,
  previous: Account,
  account: Account
) => {
  const rows = await transactionRepository.findDatesByAccountId(userId, account.id);
  const idsByBilling = new Map<string, BillingDayGroup>();
  for (const { id, date, billDueDate } of rows) {
    let due: Date | null = null;
    if (billDueDate) due = rebilledDueDate(billDueDate, previous, account);
    if (!due) due = billDueDateFor(account, date);
    let periodDate = date;
    if (due) periodDate = closingDateOf(due, account.closingDay!, account.dueDay!);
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
  await financialPeriodService.settleRows(
    userId,
    rows.map(({ id }) => id)
  );
};
