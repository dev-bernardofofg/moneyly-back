import { daysBetween, spDayString, spMidnightOf, spParts } from '@core/helpers/dates';
import {
  MONTHLY_GAP_MAX_DAYS,
  MONTHLY_GAP_MIN_DAYS,
  SUGGESTION_AMOUNT_TOLERANCE,
  SUGGESTION_MIN_EXPENSE_CHAIN,
  SUGGESTION_MIN_INCOME_CHAIN,
  SUGGESTION_MISSING_GRACE_DAYS,
} from '../subscription.constants';
import type {
  ISuggestionAmounts,
  SuggestionCoverage,
  ISuggestionDraft,
  SuggestionTransaction,
} from '../subscription.types';
import { splitByAmountBand } from './subscription-detector';

const byDate = (rows: SuggestionTransaction[]): SuggestionTransaction[] =>
  [...rows].sort((a, b) => a.date.getTime() - b.date.getTime());

const amountRange = (rows: SuggestionTransaction[]) => {
  const amounts = rows.map((row) => row.amount);
  return { minAmount: Math.min(...amounts), maxAmount: Math.max(...amounts) };
};

const isMonthlyGap = (previous: SuggestionTransaction, next: SuggestionTransaction) => {
  const days = daysBetween(previous.date, next.date);
  return days >= MONTHLY_GAP_MIN_DAYS && days <= MONTHLY_GAP_MAX_DAYS;
};

// Do lançamento mais recente para trás, até o primeiro intervalo que não é de um mês.
const monthlyChain = (rows: SuggestionTransaction[]): SuggestionTransaction[] => {
  const sorted = byDate(rows);
  let start = sorted.length - 1;
  while (start > 0 && isMonthlyGap(sorted[start - 1]!, sorted[start]!)) start -= 1;
  return sorted.slice(start);
};

// Conta os meses a partir da última cobrança: somar de um em um perderia o dia 31 em fevereiro.
const isOverdue = (last: Date, monthsAhead: number, coverage: Date) => {
  const { year, month, day } = spParts(last);
  const expected = spMidnightOf(year, month + monthsAhead, day);
  return daysBetween(expected, coverage) >= SUGGESTION_MISSING_GRACE_DAYS;
};

const coverageOf = (last: SuggestionTransaction, { accounts, today }: SuggestionCoverage): Date => {
  const account = accounts.find(({ id }) => id === last.accountId);
  if (account?.dataThrough) return account.dataThrough;
  return today;
};

const monthlyDraft = (
  chain: SuggestionTransaction[],
  amounts: ISuggestionAmounts,
  context: SuggestionCoverage
): ISuggestionDraft[] => {
  const last = chain[chain.length - 1]!;
  const coverage = coverageOf(last, context);
  // Duas faltas: a cobrança acabou.
  if (isOverdue(last.date, 2, coverage)) return [];
  const isMissing = isOverdue(last.date, 1, coverage);
  return [{ ...amounts, frequency: 'monthly', occurrences: chain.length, last, isMissing }];
};

// Com só 2 repetições, a chave não pode ter outros lançamentos (mercado, café).
const isRepeatedExpense = (chain: SuggestionTransaction[], keyRows: SuggestionTransaction[]) => {
  if (chain.length < SUGGESTION_MIN_EXPENSE_CHAIN) return false;
  if (chain.length > SUGGESTION_MIN_EXPENSE_CHAIN) return true;
  return keyRows.length === SUGGESTION_MIN_EXPENSE_CHAIN;
};

export const monthlyExpenses = (
  rows: SuggestionTransaction[],
  context: SuggestionCoverage
): ISuggestionDraft[] =>
  splitByAmountBand(rows, SUGGESTION_AMOUNT_TOLERANCE).flatMap((band) => {
    const chain = monthlyChain(band);
    if (!isRepeatedExpense(chain, rows)) return [];
    const amounts = { amount: chain[chain.length - 1]!.amount, ...amountRange(chain) };
    return monthlyDraft(chain, amounts, context);
  });

const largestOfEachMonth = (rows: SuggestionTransaction[]): SuggestionTransaction[] => {
  const months = new Map<string, SuggestionTransaction>();
  for (const row of rows) {
    const month = spDayString(row.date).slice(0, 7);
    const current = months.get(month);
    if (!current || row.amount > current.amount) months.set(month, row);
  }
  return [...months.values()];
};

// O menor valor recente: o Saldo Livre não pode prometer dinheiro que talvez não venha.
export const monthlyIncome = (
  rows: SuggestionTransaction[],
  context: SuggestionCoverage
): ISuggestionDraft[] => {
  const chain = monthlyChain(largestOfEachMonth(rows));
  if (chain.length < SUGGESTION_MIN_INCOME_CHAIN) return [];
  const range = amountRange(chain.slice(-SUGGESTION_MIN_INCOME_CHAIN));
  return monthlyDraft(chain, { amount: range.minAmount, ...range }, context);
};
