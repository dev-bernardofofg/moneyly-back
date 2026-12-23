import { spDayString } from '@core/helpers/dates';
import type { OfxTransaction, PreviousYield } from '../transaction.types';

const END_DAY = /(\d{4}-\d{2}-\d{2})$/;

/**
 * O rendimento do extrato cobre o período inteiro do arquivo, e o id leva só o fim dele. O que o
 * app guardou foi o valor e esse fim: o início do período antigo não existe. Por isso conta como
 * já somado o rendimento antigo que termina dentro do período novo, antes do fim dele.
 */
export const remainingYield = (
  row: OfxTransaction,
  from: Date,
  previous: PreviousYield[]
): number => {
  const start = spDayString(from);
  const end = spDayString(row.date);
  let remaining = row.amount;
  for (const old of previous) {
    const oldEnd = old.externalId.match(END_DAY)?.[1];
    if (oldEnd && oldEnd >= start && oldEnd < end) remaining -= old.amount;
  }
  return remaining;
};
