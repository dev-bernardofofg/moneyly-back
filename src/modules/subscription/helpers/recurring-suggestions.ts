import { spParts } from '@core/helpers/dates';
import {
  INSTALLMENT_MARK,
  isYieldExternalId,
  placeName,
  recurrenceKey,
  savingsDirectionOf,
  titleKey,
} from '@modules/transaction';
import { SUGGESTION_IGNORED_KEY, SUGGESTION_MIN_AMOUNT } from '../subscription.constants';
import type {
  IPendingDraft,
  RecurringSuggestion,
  SubscriptionCandidate,
  ISuggestionCoverage,
  ISuggestionDraft,
  ISuggestionGroup,
  SuggestionInput,
  SuggestionTransaction,
} from '../subscription.types';
import { applyMissingRule } from './missed-charges';
import { monthlyExpenses, monthlyIncome } from './monthly-suggestions';
import { groupSubscriptionCandidates } from './subscription-detector';

const isSuggestable = (row: SuggestionTransaction, key: string, registered: Set<string>) => {
  if (!key || registered.has(key)) return false;
  if (SUGGESTION_IGNORED_KEY.test(key) || INSTALLMENT_MARK.test(row.title)) return false;
  // Resgate repetido da própria poupança não é renda fixa.
  if (savingsDirectionOf(row.title, row.type)) return false;
  // Rendimento da conta varia e depende do saldo: não é salário.
  if (row.externalId && isYieldExternalId(row.externalId)) return false;
  return row.amount >= SUGGESTION_MIN_AMOUNT;
};

// O pagamento ligado pode ter outro título que o da recorrência: sem a chave dele, contaria em dobro.
const registeredKeys = ({ transactions, recurrences }: SuggestionInput): Set<string> => {
  const linked = transactions.filter((row) => row.recurringTransactionId);
  return new Set([...recurrences.map(recurrenceKey), ...linked.map((row) => titleKey(row.title))]);
};

const groupByTypeAndKey = (input: SuggestionInput): ISuggestionGroup[] => {
  const registered = registeredKeys(input);
  const groups = new Map<string, ISuggestionGroup>();
  for (const row of input.transactions) {
    const key = titleKey(row.title);
    const id = `${row.type}:${key}`;
    let group = groups.get(id);
    if (!group) group = { key, type: row.type, rows: [], total: 0 };
    group.total += 1;
    if (isSuggestable(row, key, registered)) group.rows.push(row);
    groups.set(id, group);
  }
  return [...groups.values()].filter(({ rows }) => rows.length > 0);
};

const lastOfCandidate = (
  rows: SuggestionTransaction[],
  { lastDate, averageAmount }: SubscriptionCandidate
): SuggestionTransaction => {
  const distance = (row: SuggestionTransaction) => Math.abs(row.amount - averageAmount);
  const sameDay = rows.filter((row) => row.date.toISOString() === lastDate);
  return sameDay.sort((a, b) => distance(a) - distance(b))[0]!;
};

// O detector agrupa por título: com a chave no lugar, os intermediários contam como um serviço só.
const weeklyAndYearly = (
  { key, rows }: ISuggestionGroup,
  context: ISuggestionCoverage
): ISuggestionDraft[] =>
  groupSubscriptionCandidates(rows.map((row) => ({ ...row, title: key })))
    .filter(({ cadence }) => cadence !== 'monthly')
    .flatMap((candidate) => {
      const draft: IPendingDraft = {
        amount: candidate.averageAmount,
        minAmount: candidate.averageAmount,
        maxAmount: candidate.averageAmount,
        frequency: candidate.cadence,
        occurrences: candidate.occurrences,
        last: lastOfCandidate(rows, candidate),
      };
      return applyMissingRule(draft, context);
    });

const draftsOf = (group: ISuggestionGroup, context: ISuggestionCoverage): ISuggestionDraft[] => {
  if (group.type === 'income') return monthlyIncome(group.rows, context);
  return [...monthlyExpenses(group, context), ...weeklyAndYearly(group, context)];
};

const displayName = ({ title, titleEdited, externalId }: SuggestionTransaction) => {
  if (titleEdited || !externalId) return title;
  return placeName(title);
};

const toSuggestion = (
  { key, type }: ISuggestionGroup,
  draft: ISuggestionDraft
): RecurringSuggestion => {
  const { last, frequency } = draft;
  const { day, weekday } = spParts(last.date);
  let dayOfMonth: number | null = day;
  let dayOfWeek: number | null = null;
  if (frequency === 'weekly') {
    dayOfMonth = null;
    dayOfWeek = weekday;
  }
  return {
    key,
    type,
    title: displayName(last),
    amount: draft.amount,
    minAmount: draft.minAmount,
    maxAmount: draft.maxAmount,
    categoryId: last.category.id,
    accountId: last.accountId,
    frequency,
    dayOfMonth,
    dayOfWeek,
    occurrences: draft.occurrences,
    lastDate: last.date.toISOString(),
    isMissing: draft.isMissing,
    isSuggested: !draft.isMissing,
  };
};

// Entradas primeiro, depois o maior valor.
const bySuggestionOrder = (a: RecurringSuggestion, b: RecurringSuggestion): number => {
  if (a.type === b.type) return b.amount - a.amount;
  if (a.type === 'income') return -1;
  return 1;
};

// Quem não veio não vence uma viva da mesma chave; no mesmo estado, vale o maior valor.
const byPreference = (a: ISuggestionDraft, b: ISuggestionDraft): number => {
  if (a.isMissing === b.isMissing) return b.amount - a.amount;
  if (a.isMissing) return 1;
  return -1;
};

export const suggestRecurrences = (input: SuggestionInput): RecurringSuggestion[] =>
  groupByTypeAndKey(input)
    .flatMap((group) => {
      const [preferred] = draftsOf(group, input).sort(byPreference);
      if (!preferred) return [];
      return [toSuggestion(group, preferred)];
    })
    .sort(bySuggestionOrder);
