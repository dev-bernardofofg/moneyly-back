import { daysBetween, spDayString } from '@core/helpers/dates';
import {
  ISO_MONTH_LENGTH,
  MONTHLY_GAP_MAX_DAYS,
  MONTHLY_GAP_MIN_DAYS,
  SUGGESTION_AMOUNT_TOLERANCE,
  SUGGESTION_MIN_EXPENSE_CHAIN,
  SUGGESTION_MIN_INCOME_CHAIN,
} from '../subscription.constants';
import type {
  IPendingDraft,
  ISuggestionAmounts,
  ISuggestionCoverage,
  ISuggestionDraft,
  ISuggestionGroup,
  SuggestionTransaction,
} from '../subscription.types';
import { applyMissingRule } from './missed-charges';
import { splitByAmountBand } from './subscription-detector';

const monthOf = (date: Date): string => spDayString(date).slice(0, ISO_MONTH_LENGTH);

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

const monthlyDraft = (
  chain: SuggestionTransaction[],
  amounts: ISuggestionAmounts,
  context: ISuggestionCoverage
): ISuggestionDraft[] => {
  const last = chain[chain.length - 1]!;
  const draft: IPendingDraft = {
    ...amounts,
    frequency: 'monthly',
    occurrences: chain.length,
    last,
  };
  return applyMissingRule(draft, context);
};

// Com só 2 repetições, a chave não pode ter outros lançamentos (mercado, café).
const isRepeatedExpense = (chain: SuggestionTransaction[], keyTotal: number) => {
  if (chain.length < SUGGESTION_MIN_EXPENSE_CHAIN) return false;
  if (chain.length > SUGGESTION_MIN_EXPENSE_CHAIN) return true;
  return keyTotal === SUGGESTION_MIN_EXPENSE_CHAIN;
};

export const monthlyExpenses = (
  { rows, total }: ISuggestionGroup,
  context: ISuggestionCoverage
): ISuggestionDraft[] =>
  splitByAmountBand(rows, SUGGESTION_AMOUNT_TOLERANCE).flatMap((band) => {
    const chain = monthlyChain(band);
    if (!isRepeatedExpense(chain, total)) return [];
    const amounts = { amount: chain[chain.length - 1]!.amount, ...amountRange(chain) };
    return monthlyDraft(chain, amounts, context);
  });

const largestOfEachMonth = (rows: SuggestionTransaction[]): SuggestionTransaction[] => {
  const months = new Map<string, SuggestionTransaction>();
  for (const row of rows) {
    const month = monthOf(row.date);
    const current = months.get(month);
    if (!current || row.amount > current.amount) months.set(month, row);
  }
  return [...months.values()];
};

// Mês corrente ainda aberto: uma entrada parcial da mesma chave não pode desfazer a cadeia.
const withoutPartialEntry = (
  rows: SuggestionTransaction[],
  today: Date
): SuggestionTransaction[] => {
  const sorted = byDate(rows);
  const last = sorted[sorted.length - 1];
  const previous = sorted[sorted.length - 2];
  if (!last || !previous || monthOf(last.date) !== monthOf(today)) return sorted;
  if (last.amount > previous.amount || isMonthlyGap(previous, last)) return sorted;
  return sorted.slice(0, -1);
};

// O menor valor recente: o Saldo Livre não pode prometer dinheiro que talvez não venha.
export const monthlyIncome = (
  rows: SuggestionTransaction[],
  context: ISuggestionCoverage
): ISuggestionDraft[] => {
  const chain = monthlyChain(withoutPartialEntry(largestOfEachMonth(rows), context.today));
  if (chain.length < SUGGESTION_MIN_INCOME_CHAIN) return [];
  const range = amountRange(chain.slice(-SUGGESTION_MIN_INCOME_CHAIN));
  return monthlyDraft(chain, { amount: range.minAmount, ...range }, context);
};
