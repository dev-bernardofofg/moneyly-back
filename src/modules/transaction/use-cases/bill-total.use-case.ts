import { sumAmounts } from '@core/helpers/amount';
import type { Account } from '@infra/db/schema.types';
import { resolveBillAmount } from '@modules/account/helpers/bill-amount';
import { cardOpenBillRepository } from '@modules/account/repositories/card-open-bill.repository';
import { financialPeriodService } from '@modules/financial-period';
import { transactionRepository } from '../repositories/transaction.repository';
import type { ProjectedInstallment } from '../transaction.types';
import { projectedInstallments } from './projected-installments.use-case';

// `installments` evita recalcular as parcelas quando o chamador já as tem.
const readBill = async (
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
  const informed = openBills.find(
    (row) => row.accountId === card.id && row.dueDate.getTime() === dueDate.getTime()
  );
  const purchases = rows.reduce((total, row) => total + row.total, 0);
  const total = resolveBillAmount(purchases + projected, informed ? informed.amount : null).amount;
  return { total, hasPurchases: rows.length > 0, hasInformed: Boolean(informed), projected };
};

/**
 * Total da fatura do cartão que vence na data: o maior entre o valor informado pelo usuário e o
 * que o app conhece (compras do cartão no período do vencimento mais parcelas previstas).
 */
export const billTotal = async (
  userId: string,
  card: Account,
  dueDate: Date,
  installments?: ProjectedInstallment[]
) => (await readBill(userId, card, dueDate, installments)).total;

/**
 * Total que pode marcar a fatura como paga: precisa vir de compras importadas ou de valor
 * informado. Só parcelas previstas dão null, porque a fatura real pode ser maior.
 */
export const settleableBillTotal = async (
  userId: string,
  card: Account,
  dueDate: Date,
  installments?: ProjectedInstallment[]
) => {
  const bill = await readBill(userId, card, dueDate, installments);
  if (bill.projected > 0 && !bill.hasPurchases && !bill.hasInformed) return null;
  return bill.total;
};
