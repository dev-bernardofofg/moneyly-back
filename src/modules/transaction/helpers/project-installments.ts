import { spMidnightOf, spParts } from '@core/helpers/dates';
import { dueDateInPeriod } from '@modules/account/helpers/billing-date';
import type { Account } from '@infra/db/schema.types';
import type { BillLineRow } from '../repositories/ITransactionRepository';
import { INSTALLMENT_TOLERANCE_CENTS } from '../transaction.constants';
import type {
  BillLine,
  BillRange,
  InstallmentLine,
  ProjectedInstallment,
} from '../transaction.types';

// Nubank: "Parcela 2/3". Inter: "(Parcela 03 de 04)", às vezes no meio do título.
// Três dígitos no máximo: o título vem de arquivo, e cada número vira uma parcela projetada.
const INSTALLMENT = /\(?Parcela (\d{1,3})(?!\d)(?:\/| de )(\d{1,3})(?!\d)\)?/i;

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
  const mark = line.title.match(INSTALLMENT);
  if (!mark) return [];
  const title = line.title.replace(mark[0], '').replace(/\s+/g, ' ').trim();
  return [{ ...line, title, number: Number(mark[1]), total: Number(mark[2]) }];
};

// Série: cartão, título, total e valor. A data muda de um mês para o outro e fica fora.
const groupSeries = (lines: InstallmentLine[]) => {
  const groups = new Map<string, InstallmentLine[][]>();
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

const projectSeries = (
  series: InstallmentLine[],
  { first, last }: BillRange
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
    for (let number = line.number + 1; number <= line.total; number++) {
      const index = anticipated.findIndex(
        (early) => early.number === number && early.due.getTime() >= purchaseStart
      );
      // Cada antecipada desconta uma vez só: compras iguais projetam em dobro.
      if (index >= 0) {
        anticipated.splice(index, 1);
        continue;
      }
      const due = shiftDue(line, projected.length + 1);
      projected.push({ accountId, due, amount, categoryId, categoryName });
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

export const projectInstallments = (lines: BillLine[]): ProjectedInstallment[] => {
  // Só a última fatura projeta: compra cancelada ou quitada já saiu dela.
  const ranges = toBillRanges(lines);
  return groupSeries(lines.flatMap(toInstallment)).flatMap((series) =>
    projectSeries(series, ranges.get(series[0]!.accountId)!)
  );
};
