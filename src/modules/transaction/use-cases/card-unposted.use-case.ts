import { accountRepository, cardOpenBillRepository } from '@modules/account';
import { billsClosingIn, unpostedRowsOf } from '../helpers/card-unposted';
import { transactionRepository } from '../repositories/transaction.repository';
import type { CardUnpostedRow, UnpostedInformed, UnpostedPeriod } from '../transaction.types';
import { projectedInstallments } from './projected-installments.use-case';

/**
 * Parte sem lançamento das faturas que fecham em cada período. Uma leitura só para todos os
 * períodos: média e histórico pedem vários de uma vez.
 */
export const cardUnpostedByPeriod = async (
  userId: string,
  periods: UnpostedPeriod[]
): Promise<Map<string, CardUnpostedRow[]>> => {
  const byPeriod = new Map(periods.map(({ id }) => [id, [] as CardUnpostedRow[]]));
  if (periods.length === 0) return byPeriod;

  const [accounts, openBills] = await Promise.all([
    accountRepository.findActiveByUserId(userId),
    cardOpenBillRepository.findByUserId(userId),
  ]);
  const cards = accounts.filter((account) => account.type === 'credit_card');
  const bills = billsClosingIn(cards, periods);
  if (bills.length === 0) return byPeriod;

  const from = bills.reduce(
    (earliest, bill) => (bill.due < earliest ? bill.due : earliest),
    bills[0]!.due
  );
  const [posted, installments] = await Promise.all([
    transactionRepository.sumCardBillByDue(
      userId,
      cards.map((card) => card.id),
      from
    ),
    projectedInstallments(userId, cards),
  ]);

  for (const { periodId, accountId, due } of bills) {
    const isThisBill = (row: { accountId: string; due: Date }) =>
      row.accountId === accountId && row.due.getTime() === due.getTime();
    const informed = openBills.find(
      (row) => row.accountId === accountId && row.dueDate.getTime() === due.getTime()
    );
    let informedBill: UnpostedInformed | null = null;
    if (informed) {
      informedBill = { amount: informed.amount, carriedAmount: informed.carriedAmount };
    }
    const postedTotal = posted.filter(isThisBill).reduce((sum, row) => sum + row.total, 0);
    byPeriod
      .get(periodId)!
      .push(
        ...unpostedRowsOf(accountId, postedTotal, installments.filter(isThisBill), informedBill)
      );
  }
  return byPeriod;
};

export const cardUnposted = async (
  userId: string,
  period: UnpostedPeriod
): Promise<CardUnpostedRow[]> => (await cardUnpostedByPeriod(userId, [period])).get(period.id)!;
