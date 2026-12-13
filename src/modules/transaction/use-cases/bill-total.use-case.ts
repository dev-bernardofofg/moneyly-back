import { sumAmounts } from '@core/helpers/amount';
import { accountRepository } from '@modules/account/repositories/account.repository';
import { cardOpenBillRepository } from '@modules/account/repositories/card-open-bill.repository';
import { financialPeriodService } from '@modules/financial-period';
import { transactionRepository } from '../repositories/transaction.repository';
import { projectedInstallments } from './projected-installments.use-case';

/**
 * Total da fatura do cartão que vence na data: o maior entre o valor informado pelo usuário e o
 * que o app conhece (compras do cartão no período do vencimento mais parcelas previstas).
 */
export const billTotal = async (userId: string, cardId: string, dueDate: Date) => {
  const card = await accountRepository.findByIdAndUserId(cardId, userId);
  const cards = card ? [card] : [];
  const periodId = await financialPeriodService.findOrCreatePeriodForDate(userId, dueDate);
  const [rows, installments, openBills] = await Promise.all([
    transactionRepository.sumCardBillByAccountAndCategory(userId, periodId, [cardId]),
    projectedInstallments(userId, cards),
    cardOpenBillRepository.findByUserId(userId),
  ]);

  const projected = sumAmounts(
    installments.filter((bill) => bill.due.getTime() === dueDate.getTime())
  );
  const known = rows.reduce((total, row) => total + row.total, projected);
  const informed = openBills.find(
    (row) => row.accountId === cardId && row.dueDate.getTime() === dueDate.getTime()
  );
  if (informed && informed.amount > known) return informed.amount;
  return known;
};
