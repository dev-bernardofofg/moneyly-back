import { spDayString } from '@core/helpers/dates';
import type { Account } from '@infra/db/schema.types';
import { financialPeriodService } from '@modules/financial-period';
import { billingDateFor } from '@modules/account/helpers/billing-date';
import { transactionRepository } from '@modules/transaction/repositories/transaction.repository';
import type { BillingDayGroup } from '../account-management.types';

// Fechamento/vencimento mudou: cada compra pode cair em outra fatura e outro período.
export const reassignBillingPeriods = async (userId: string, account: Account) => {
  const rows = await transactionRepository.findDatesByAccountId(userId, account.id);
  const idsByBillingDay = new Map<string, BillingDayGroup>();
  for (const { id, date } of rows) {
    const billingDate = billingDateFor(account, date);
    const day = spDayString(billingDate);
    let group = idsByBillingDay.get(day);
    if (!group) group = { date: billingDate, ids: [] };
    group.ids.push(id);
    idsByBillingDay.set(day, group);
  }
  for (const { date, ids } of idsByBillingDay.values()) {
    const periodId = await financialPeriodService.findOrCreatePeriodForDate(userId, date);
    await transactionRepository.setPeriodId(userId, ids, periodId);
  }
};
