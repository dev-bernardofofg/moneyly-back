import { spMidnightOf, spParts } from '@core/helpers/dates';
import { dueDateInPeriod } from '@modules/account/helpers/billing-date';
import type { Account } from '@infra/db/schema.types';
import type { BillLineRow } from '../repositories/ITransactionRepository';
import {
  BILL_LINE_PREFIXES,
  INSTALLMENT_MARK,
  INSTALLMENT_TOLERANCE_CENTS,
} from '../transaction.constants';
import type {
  BillLine,
  BillRange,
  InstallmentLine,
  InstallmentSeriesKey,
  ProjectedInstallment,
} from '../transaction.types';

export const toBillLines = (
  rows: BillLineRow[],
  cards: Pick<Account, 'id' | 'dueDay'>[]
): BillLine[] => {
  const dueDays = new Map(cards.map(({ id, dueDay }) => [id, dueDay]));
  return rows.flatMap(({ startDate, endDate, ...row }) => {
    const dueDay = dueDays.get(row.accountId);
    if (!dueDay) return [];
    const due = dueDateInPeriod(dueDay, startDate, endDate);
    return due ? [{ ...row, due, dueDay }] : [];
  });
};

const toInstallment = (line: BillLine): InstallmentLine[] => {
  const mark = line.title.match(INSTALLMENT_MARK);
  if (!mark) return [];
  // Nubank escreve "Loja - Parcela 2/3": sem a marca sobra o hífen solto na ponta.
  const title = line.title
    .replace(mark[0], '')
    .replace(/\s+/g, ' ')
    .replace(/^[\s-]+|[\s-]+$/g, '');
  return [{ ...line, title, number: Number(mark[1]), total: Number(mark[2]) }];
};

export const toInstallmentLines = (lines: BillLine[]): InstallmentLine[] =>
  lines.flatMap(toInstallment);

// Série: cartão, título, total e valor. A data muda de um mês para o outro e fica fora.
export const groupSeries = <T extends InstallmentSeriesKey>(lines: T[]): T[][] => {
  const groups = new Map<string, T[][]>();
  for (const line of [...lines].sort((a, b) => a.amount - b.amount)) {
    const key = JSON.stringify([line.accountId, line.title, line.total]);
    let group = groups.get(key);
    if (!group) {
      group = [];
      groups.set(key, group);
    }
    const series = group.at(-1);
    const tolerance = line.total * INSTALLMENT_TOLERANCE_CENTS;
    if (series && line.amount - series[0]!.amount <= tolerance) series.push(line);
    else group.push([line]);
  }
  return [...groups.values()].flat();
};

// Vencimento do mesmo cartão a `months` faturas da linha.
const shiftDue = ({ due, dueDay }: InstallmentLine, months: number) => {
  const { year, month } = spParts(due);
  return spMidnightOf(year, month + months, dueDay);
};

// Número que aparece sem continuar a compra é antecipação.
const continuesPurchase = (line: InstallmentLine, series: InstallmentLine[], firstDue: number) => {
  const due = line.due.getTime();
  // Sem fatura anterior não há como separar antecipação de outra compra igual.
  if (line.number === 1 || due === firstDue) return true;
  // Só a fatura do mês anterior: uma compra igual já encerrada também tem a N-1.
  const previousDue = shiftDue(line, -1).getTime();
  const followsPreviousBill = series.some(
    (other) => other.number === line.number - 1 && other.due.getTime() === previousDue
  );
  if (followsPreviousBill) return true;
  return series.every((other) => other.due.getTime() !== due || other.number >= line.number);
};

// Mesma compra e número, lançada na fatura em que a parcela cairia. Sem a fatura, a linha de uma
// compra igual descontaria a parcela da outra.
const isPostedInstallment = (
  posted: InstallmentLine,
  line: InstallmentLine,
  number: number,
  due: Date
) =>
  posted.accountId === line.accountId &&
  posted.title === line.title &&
  posted.total === line.total &&
  posted.number === number &&
  posted.due.getTime() === due.getTime() &&
  Math.abs(posted.amount - line.amount) <= line.total * INSTALLMENT_TOLERANCE_CENTS;

const projectSeries = (
  series: InstallmentLine[],
  { first, last }: BillRange,
  posted: InstallmentLine[]
): ProjectedInstallment[] => {
  const anticipated: InstallmentLine[] = [];
  const current: InstallmentLine[] = [];
  for (const line of series) {
    if (!continuesPurchase(line, series, first)) anticipated.push(line);
    else if (line.due.getTime() === last) current.push(line);
  }
  // Número menor é compra mais nova, que aceita menos antecipações: escolhe primeiro.
  current.sort((a, b) => a.number - b.number);

  return current.flatMap((line) => {
    const { accountId, amount, categoryId, categoryName } = line;
    // Antecipação anterior à 1ª fatura da compra é de uma compra antiga.
    const purchaseStart = shiftDue(line, 1 - line.number).getTime();
    const projected: ProjectedInstallment[] = [];
    let billsAhead = 0;
    for (let number = line.number + 1; number <= line.total; number++) {
      const index = anticipated.findIndex(
        (early) => early.number === number && early.due.getTime() >= purchaseStart
      );
      // Cada antecipada desconta uma vez só: compras iguais projetam em dobro.
      if (index >= 0) {
        anticipated.splice(index, 1);
        continue;
      }
      billsAhead++;
      const due = shiftDue(line, billsAhead);
      // Parcela que já chegou por outro arquivo (OFX, manual) ocupa a fatura dela sem projeção.
      // `posted` é de todas as séries: cada linha desconta uma projeção só.
      const postedIndex = posted.findIndex((other) =>
        isPostedInstallment(other, line, number, due)
      );
      if (postedIndex >= 0) {
        posted.splice(postedIndex, 1);
        continue;
      }
      projected.push({
        accountId,
        due,
        amount,
        categoryId,
        categoryName,
        title: line.title,
        number,
        total: line.total,
      });
    }
    return projected;
  });
};

// Primeira e última fatura importada de cada cartão.
const toBillRanges = (lines: BillLine[]) => {
  const ranges = new Map<string, BillRange>();
  for (const { accountId, due } of lines) {
    const time = due.getTime();
    let range = ranges.get(accountId);
    if (!range) {
      range = { first: time, last: time };
      ranges.set(accountId, range);
    }
    if (time < range.first) range.first = time;
    if (time > range.last) range.last = time;
  }
  return ranges;
};

// `lines`: faturas em PDF. `posted`: o resto do cartão, que pode já trazer a parcela seguinte.
export const projectInstallments = (
  lines: BillLine[],
  posted: BillLine[] = []
): ProjectedInstallment[] => {
  // Só a última fatura projeta: compra cancelada ou quitada já saiu dela.
  const ranges = toBillRanges(lines);
  const postedInstallments = posted.flatMap(toInstallment);
  return groupSeries(lines.flatMap(toInstallment)).flatMap((series) =>
    projectSeries(series, ranges.get(series[0]!.accountId)!, postedInstallments)
  );
};

const isPdfBillRow = ({ externalId }: BillLineRow) =>
  externalId !== null && BILL_LINE_PREFIXES.some((prefix) => externalId.startsWith(prefix));

// Só fatura em PDF projeta: OFX e lançamento manual não dizem qual é a última fatura fechada.
export const projectCardInstallments = (
  rows: BillLineRow[],
  cards: Pick<Account, 'id' | 'dueDay'>[]
): ProjectedInstallment[] => {
  const billed = rows.filter(isPdfBillRow);
  const posted = rows.filter((row) => !isPdfBillRow(row));
  return projectInstallments(toBillLines(billed, cards), toBillLines(posted, cards));
};
