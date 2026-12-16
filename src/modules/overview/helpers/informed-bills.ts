import { sumAmounts } from '@core/helpers/amount';
import type { Account, CardOpenBill } from '@infra/db/schema.types';
import { resolveBillAmount } from '@modules/account/helpers/bill-amount';
import { billDueDateFor } from '@modules/account/helpers/billing-date';
import type {
  AppliedInformedBills,
  BillAmount,
  InformedBill,
  InformedBillsSummary,
  PredictedBillAmount,
} from '../overview.types';

const billKey = ({ accountId, due }: BillAmount) => `${accountId}:${due.getTime()}`;

/** Cobrança até o dia do informe já está no valor informado da fatura dela. */
export const isCoveredByInformed = (row: InformedBill, date: Date) =>
  date.getTime() <= row.informedAt.getTime();

/** Cobrança no cartão que o valor informado da fatura dela já inclui (mesmo corte do Saldo Livre). */
export const isChargeInformed = (
  informed: InformedBill[],
  card: Pick<Account, 'id' | 'type' | 'closingDay' | 'dueDay'>,
  date: Date
) => {
  const due = billDueDateFor(card, date);
  if (!due) return false;
  const row = informed.find(
    (bill) => bill.accountId === card.id && bill.due.getTime() === due.getTime()
  );
  if (!row) return false;
  return isCoveredByInformed(row, date);
};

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
  // Com informe vale o dia dele: cobrança até lá já está no número do banco, e a de depois entra
  // mesmo antes da cobertura do cartão. Sem informe vale a cobertura.
  const added = predicted.filter((bill) => {
    const row = informedByKey.get(billKey(bill));
    if (!row) return bill.date.getTime() > bill.covered.getTime();
    return !isCoveredByInformed(row, bill.date);
  });

  return { bills: [...replaced, ...untouched, ...added], informedUsed };
};

// Informe mais antigo de cada cartão: de onde a cobrança do cartão passa a contar.
export const oldestInformedAt = (informed: InformedBill[]) => {
  const oldest = new Map<string, Date>();
  for (const { accountId, informedAt } of informed) {
    const current = oldest.get(accountId);
    if (!current || informedAt.getTime() < current.getTime()) oldest.set(accountId, informedAt);
  }
  return oldest;
};

export const summarizeInformedBills = (informed: InformedBill[]): InformedBillsSummary | null => {
  if (informed.length === 0) return null;
  // Data mais antiga: a mais recente esconderia um valor velho dentro da soma.
  const oldest = informed.reduce((best, row) => (row.informedAt < best.informedAt ? row : best));
  return { amount: sumAmounts(informed), informedAt: oldest.informedAt.toISOString() };
};
