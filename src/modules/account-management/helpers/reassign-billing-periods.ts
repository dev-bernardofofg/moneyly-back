import { spDayString } from '@core/helpers/dates';
import type { Account } from '@infra/db/schema.types';
import { financialPeriodService } from '@modules/financial-period';
import type { DbTransaction } from '@modules/financial-period/financial-period.types';
import {
  billDueDateFor,
  closingDateOf,
  rebilledDueDate,
} from '@modules/account/helpers/billing-date';
import { transactionRepository } from '@modules/transaction/repositories/transaction.repository';
import type { BillingAssignment, BillingDayGroup, BillingPlan } from '../account-management.types';

// Fechamento/vencimento mudou: a compra gravada segue na fatura que fecha no mesmo mês.
// Só lê e cria os períodos; a gravação das compras fica em applyBillingPeriods, dentro da transação.
export const planBillingPeriods = async (
  userId: string,
  previous: Account,
  account: Account
): Promise<BillingPlan> => {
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
  const assignments: BillingAssignment[] = [];
  for (const { date, billDueDate, ids } of idsByBilling.values()) {
    const periodId = await financialPeriodService.findOrCreatePeriodForDate(userId, date);
    assignments.push({ periodId, billDueDate, ids });
  }
  return { assignments, rowIds: rows.map(({ id }) => id) };
};

export const applyBillingPeriods = async (
  tx: DbTransaction,
  userId: string,
  { assignments }: BillingPlan
) => {
  for (const { periodId, billDueDate, ids } of assignments) {
    await transactionRepository.setBilling(userId, ids, { periodId, billDueDate }, tx);
  }
};
