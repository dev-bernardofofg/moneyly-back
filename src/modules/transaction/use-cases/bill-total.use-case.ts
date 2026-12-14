import { sumAmounts } from '@core/helpers/amount';
import type { Account } from '@infra/db/schema.types';
import { resolveBillAmount } from '@modules/account/helpers/bill-amount';
import { cardOpenBillRepository } from '@modules/account/repositories/card-open-bill.repository';
import { financialPeriodService } from '@modules/financial-period';
import { transactionRepository } from '../repositories/transaction.repository';
import type { ProjectedInstallment } from '../transaction.types';
import { projectedInstallments } from './projected-installments.use-case';

/**
 * Total da fatura do cartão que vence na data: o maior entre o valor informado pelo usuário e o
 * que o app conhece (compras do cartão no período do vencimento mais parcelas previstas).
 * `installments` evita recalcular as parcelas quando o chamador já as tem.
 */
export const billTotal = async (
  userId: string,
  card: Account,
  dueDate: Date,
  installments?: ProjectedInstallment[]
) => {
  let allInstallments = installments;
  if (!allInstallments) allInstallments = await projectedInstallments(userId, [card]);
  const periodId = await financialPeriodService.findOrCreatePeriodForDate(userId, dueDate);
  const [rows, openBills] = await Promise.all([
    transactionRepository.sumCardBillByAccountAndCategory(userId, periodId, [card.id]),
    cardOpenBillRepository.findByUserId(userId),
  ]);

  const projected = sumAmounts(
    allInstallments.filter(
      (bill) => bill.accountId === card.id && bill.due.getTime() === dueDate.getTime()
    )
  );
  const known = rows.reduce((total, row) => total + row.total, projected);
  const informed = openBills.find(
    (row) => row.accountId === card.id && row.dueDate.getTime() === dueDate.getTime()
  );
  return resolveBillAmount(known, informed ? informed.amount : null).amount;
};
