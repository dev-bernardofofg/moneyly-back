import { sumAmounts } from '@core/helpers/amount';
import type { CardOpenBill } from '@infra/db/schema.types';
import { resolveBillAmount } from '@modules/account/helpers/bill-amount';
import type {
  AppliedInformedBills,
  BillAmount,
  InformedBill,
  InformedBillsSummary,
  PredictedBillAmount,
} from '../overview.types';

const billKey = ({ accountId, due }: BillAmount) => `${accountId}:${due.getTime()}`;

// Cartão removido continua com linhas na tabela: só os ativos contam.
export const toInformedBills = (rows: CardOpenBill[], cardIds: string[]): InformedBill[] =>
  rows.flatMap(({ accountId, dueDate, amount, informedAt }) =>
    cardIds.includes(accountId) ? [{ accountId, due: dueDate, amount, informedAt }] : []
  );

export const applyInformedBills = (
  imported: BillAmount[],
  predicted: PredictedBillAmount[],
  informed: InformedBill[]
): AppliedInformedBills => {
  const informedByKey = new Map(informed.map((row) => [billKey(row), row]));
  const informedUsed: InformedBill[] = [];

  const replaced = informed.map((row) => {
    const known = sumAmounts(imported.filter((bill) => billKey(bill) === billKey(row)));
    const { amount, informedUsed: used } = resolveBillAmount(known, row.amount);
    if (used) informedUsed.push(row);
    return { accountId: row.accountId, due: row.due, amount };
  });
  const untouched = imported.filter((bill) => !informedByKey.has(billKey(bill)));
  // Cobrança até o dia do informe já está no número do banco.
  const added = predicted.filter((bill) => {
    const row = informedByKey.get(billKey(bill));
    if (!row) return true;
    return bill.date.getTime() > row.informedAt.getTime();
  });

  return { bills: [...replaced, ...untouched, ...added], informedUsed };
};

export const summarizeInformedBills = (informed: InformedBill[]): InformedBillsSummary | null => {
  if (informed.length === 0) return null;
  // Data mais antiga: a mais recente esconderia um valor velho dentro da soma.
  const oldest = informed.reduce((best, row) => (row.informedAt < best.informedAt ? row : best));
  return { amount: sumAmounts(informed), informedAt: oldest.informedAt.toISOString() };
};
