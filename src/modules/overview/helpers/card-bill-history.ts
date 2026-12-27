import { sumAmounts } from '@core/helpers/amount';
import { spMidnightOf, spParts } from '@core/helpers/dates';
import type { Account } from '@infra/db/schema.types';
import { resolveBillAmount } from '@modules/account';
import type { BillAmount } from '@modules/account';
import { groupSeries } from '@modules/transaction';
import type { InstallmentLine, ProjectedInstallment } from '@modules/transaction';
import { HISTORY_BILLS_AHEAD, HISTORY_BILLS_BACK, MONTHS_PER_YEAR } from '../overview.constants';
import type {
  CardBillHistoryBill,
  CardBillHistoryStatus,
  CashCalendar,
  DueRange,
  HistoryBillsInput,
  InstallmentItem,
  InstallmentSeriesCell,
} from '../overview.types';
import { toCategories } from './card-bills';
import { isStillDue } from './free-balance-dates';

const monthsBetween = (from: Date, to: Date) => {
  const start = spParts(from);
  const end = spParts(to);
  return (end.year - start.year) * MONTHS_PER_YEAR + (end.month - start.month);
};

const hasDue = (dues: Date[], due: Date) => dues.some((item) => item.getTime() === due.getTime());

export const dueRangeOf = (items: Pick<BillAmount, 'due'>[]): DueRange => {
  const [head] = items;
  if (!head) return { first: null, last: null };
  return items.reduce<DueRange & { first: Date; last: Date }>(
    ({ first, last }, { due }) => ({
      first: due.getTime() < first.getTime() ? due : first,
      last: due.getTime() > last.getTime() ? due : last,
    }),
    { first: head.due, last: head.due }
  );
};

export const historyDueDates = (
  card: Pick<Account, 'dueDay'>,
  openDue: Date,
  firstKnown: Date | null,
  lastAhead: Date | null
): Date[] => {
  let back = 0;
  if (firstKnown) {
    back = Math.min(HISTORY_BILLS_BACK, Math.max(0, monthsBetween(firstKnown, openDue)));
  }
  let ahead = 0;
  if (lastAhead) {
    ahead = Math.min(HISTORY_BILLS_AHEAD, Math.max(0, monthsBetween(openDue, lastAhead)));
  }
  const { year, month } = spParts(openDue);
  return Array.from({ length: back + ahead + 1 }, (_, index) =>
    spMidnightOf(year, month - back + index, card.dueDay!)
  );
};

const statusOf = (due: Date, openDue: Date): CardBillHistoryStatus => {
  if (due.getTime() < openDue.getTime()) return 'closed';
  if (due.getTime() > openDue.getTime()) return 'projected';
  return 'open';
};

export const toHistoryBills = ({
  dues,
  openDue,
  known,
  posted,
  projected,
  informed,
  payments,
  categoryTotals,
}: HistoryBillsInput): CardBillHistoryBill[] =>
  dues.map((due) => {
    const isDue = (item: { due: Date }) => item.due.getTime() === due.getTime();
    const purchases = sumAmounts(known.filter(isDue));
    const paid = payments.find((row) => row.dueDate.getTime() === due.getTime());
    const informedRow = informed.find(isDue);

    // Mesma regra do Saldo Livre e do dashboard, paga ou não: fatura paga antes de o extrato
    // chegar ainda não tem lançamento, e mostraria zero.
    const forecast = sumAmounts(projected.filter(isDue));
    let informedAmount: number | null = null;
    if (informedRow) informedAmount = informedRow.amount;
    const total = resolveBillAmount(purchases + forecast, informedAmount).amount;
    let installments = sumAmounts(posted.filter(isDue)) + forecast;
    let payment: CardBillHistoryBill['payment'] = null;
    if (paid) payment = { paidAt: paid.paidAt, source: paid.source };
    // Estorno pode deixar o total abaixo das parcelas: a barra nunca passa do total.
    installments = Math.max(0, Math.min(installments, total));

    return {
      dueDate: due,
      status: statusOf(due, openDue),
      total,
      installments,
      other: Math.max(0, total - installments),
      informed: informedAmount,
      payment,
      projected: forecast,
      categories: toCategories(categoryTotals.filter(isDue), projected.filter(isDue)),
    };
  });

const toCell = (
  line: InstallmentLine | ProjectedInstallment,
  projected: boolean
): InstallmentSeriesCell => ({
  accountId: line.accountId,
  title: line.title,
  total: line.total,
  amount: line.amount,
  number: line.number,
  due: line.due,
  projected,
});

// `pendingFrom`: piso da dívida, o mesmo do dashboard. Antes dele o histórico pode não ter marcação,
// e contaria compra antiga como devida, mesmo com o extrato atrasado.
export const toInstallmentItems = (
  posted: InstallmentLine[],
  projected: ProjectedInstallment[],
  dues: Date[],
  paidDues: Date[],
  pendingFrom: Date,
  { today, coverage }: CashCalendar
): InstallmentItem[] => {
  const [firstDue] = dues;
  if (!firstDue) return [];
  // Só da primeira coluna em diante: compra igual e já encerrada não entra na série da atual.
  const cells = [
    ...posted.map((line) => toCell(line, false)),
    ...projected.map((line) => toCell(line, true)),
  ].filter((cell) => cell.due.getTime() >= firstDue.getTime());
  const isOwed = (cell: InstallmentSeriesCell) =>
    cell.due.getTime() >= pendingFrom.getTime() &&
    isStillDue(cell.due, today, coverage) &&
    !hasDue(paidDues, cell.due);
  const items = groupSeries(cells).flatMap((series): InstallmentItem[] => {
    const shown = series
      .filter((cell) => hasDue(dues, cell.due))
      .sort((a, b) => a.due.getTime() - b.due.getTime() || a.number - b.number);
    if (shown.length === 0) return [];
    const latest = series.reduce((best, cell) => (cell.number > best.number ? cell : best));
    return [
      {
        title: latest.title,
        amount: latest.amount,
        count: latest.total,
        // Parcela além da última coluna também é dívida: conta aqui, mesmo fora da tabela.
        remaining: sumAmounts(series.filter(isOwed)),
        installments: shown.map((cell) => ({
          number: cell.number,
          dueDate: cell.due,
          projected: cell.projected,
          amount: cell.amount,
        })),
      },
    ];
  });
  return items.sort((a, b) => b.remaining - a.remaining || a.title.localeCompare(b.title));
};
