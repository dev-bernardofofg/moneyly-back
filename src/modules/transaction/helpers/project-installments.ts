import { spMidnightOf, spParts } from '@core/helpers/dates';
import { dueDateInPeriod } from '@modules/account/helpers/billing-date';
import type { Account } from '@infra/db/schema.types';
import type { BillLineRow } from '../repositories/ITransactionRepository';
import { INSTALLMENT_TOLERANCE_CENTS } from '../transaction.constants';
import type { BillLine, InstallmentLine, ProjectedInstallment } from '../transaction.types';

// Nubank: "Parcela 2/3". Inter: "(Parcela 03 de 04)", às vezes no meio do título.
const INSTALLMENT = /\(?Parcela (\d+)(?:\/| de )(\d+)\)?/i;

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

// Número que aparece sem continuar a compra é antecipação.
const continuesPurchase = (line: InstallmentLine, series: InstallmentLine[]) => {
  if (line.number === 1) return true;
  const due = line.due.getTime();
  const followsEarlierBill = series.some(
    (other) => other.number === line.number - 1 && other.due.getTime() < due
  );
  if (followsEarlierBill) return true;
  return series.every((other) => other.due.getTime() !== due || other.number >= line.number);
};

const projectSeries = (series: InstallmentLine[], lastDue: number): ProjectedInstallment[] => {
  const anticipated: number[] = [];
  const current: InstallmentLine[] = [];
  for (const line of series) {
    if (!continuesPurchase(line, series)) anticipated.push(line.number);
    else if (line.due.getTime() === lastDue) current.push(line);
  }

  return current.flatMap((line) => {
    const { accountId, amount, categoryId, categoryName, dueDay } = line;
    const { year, month } = spParts(line.due);
    const projected: ProjectedInstallment[] = [];
    for (let number = line.number + 1; number <= line.total; number++) {
      const index = anticipated.indexOf(number);
      // Cada antecipada desconta uma vez só: compras iguais projetam em dobro.
      if (index >= 0) {
        anticipated.splice(index, 1);
        continue;
      }
      const due = spMidnightOf(year, month + projected.length + 1, dueDay);
      projected.push({ accountId, due, amount, categoryId, categoryName });
    }
    return projected;
  });
};

export const projectInstallments = (lines: BillLine[]): ProjectedInstallment[] => {
  // Só a última fatura de cada cartão projeta: compra cancelada ou quitada já saiu dela.
  const lastDues = new Map<string, number>();
  for (const { accountId, due } of lines) {
    const known = lastDues.get(accountId);
    if (!known || due.getTime() > known) lastDues.set(accountId, due.getTime());
  }

  return groupSeries(lines.flatMap(toInstallment)).flatMap((series) =>
    projectSeries(series, lastDues.get(series[0]!.accountId)!)
  );
};
