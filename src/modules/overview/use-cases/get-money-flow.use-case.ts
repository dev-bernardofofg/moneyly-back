import { spMidnightOf, spParts } from '@core/helpers/dates';
import { NotFoundError } from '@core/errors';
import type { FinancialPeriod } from '@infra/db/schema.types';
import {
  accountRepository,
  billPaymentOutflowRepository,
  cardOpenBillRepository,
  toInformedBills,
} from '@modules/account';
import type { BillAmount } from '@modules/account';
import { financialPeriodService } from '@modules/financial-period';
import { projectedInstallments, transactionRepository } from '@modules/transaction';
import { transferRepository } from '@modules/transfer';
import { toDueBills } from '../helpers/card-bills';
import {
  settleableBills,
  sumTransfers,
  toFlowAccounts,
  toFlowBillPayments,
  toFlowCategories,
} from '../helpers/money-flow';
import { MONEY_FLOW_BILL_MONTHS_BACK } from '../overview.constants';
import type { IMoneyFlow } from '../overview.types';

export const getMoneyFlowUseCase = async (
  userId: string,
  periodId?: string
): Promise<IMoneyFlow> => {
  let period: FinancialPeriod | undefined;
  if (periodId) period = await financialPeriodService.getPeriodById(periodId, userId);
  else period = await financialPeriodService.ensureCurrentPeriodExists(userId);
  if (!period) throw new NotFoundError('Período não encontrado');

  const accounts = await accountRepository.findAllByUserId(userId);
  // Removidos entram: o pagamento pode ser de um cartão que já saiu.
  const cards = accounts.filter((account) => account.type === 'credit_card');
  const [rows, transfers, outflows] = await Promise.all([
    transactionRepository.sumFlowByAccountAndCategory(userId, period.id),
    transferRepository.findInRange(userId, period.startDate, period.endDate),
    billPaymentOutflowRepository.findInRange(userId, period.startDate, period.endDate),
  ]);

  // Sem pagamento não há o que identificar, e as parcelas previstas leem todas as faturas já importadas.
  let bills: BillAmount[] = [];
  if (outflows.length > 0) {
    const cardIds = cards.map((card) => card.id);
    const { year, month, day } = spParts(period.startDate);
    const billsFrom = spMidnightOf(year, month - MONEY_FLOW_BILL_MONTHS_BACK, day);
    const [dueTotals, installments, openBillRows] = await Promise.all([
      transactionRepository.sumCardBillByDue(userId, cardIds, billsFrom),
      projectedInstallments(userId, cards),
      cardOpenBillRepository.findByUserId(userId),
    ]);
    bills = settleableBills(
      toDueBills(dueTotals),
      installments,
      toInformedBills(openBillRows, cardIds)
    );
  }

  const movedIds = new Set([
    ...rows.map((row) => row.accountId),
    ...transfers.flatMap((transfer) => [transfer.fromAccountId, transfer.toAccountId]),
    ...outflows.map((outflow) => outflow.accountId),
  ]);

  return {
    periodId: period.id,
    accounts: toFlowAccounts(accounts, movedIds),
    income: toFlowCategories(rows, 'income'),
    expenses: toFlowCategories(rows, 'expense'),
    transfers: sumTransfers(transfers),
    billPayments: toFlowBillPayments(outflows, cards, bills),
  };
};
