import { daysBetween, spMidnightOf, spMidnightPlusDays, spParts } from '@core/helpers/dates';
import {
  DAYS_PER_WEEK,
  SUGGESTION_MISSING_GRACE_DAYS,
  SUGGESTION_STOPPED_MISSES,
} from '../subscription.constants';
import type {
  IPendingDraft,
  ISuggestionDraft,
  SubscriptionCadence,
  SuggestionCoverage,
  SuggestionTransaction,
} from '../subscription.types';

// Conta a partir da última cobrança: somar de um em um perderia o dia 31 em fevereiro.
const expectedCharge = (last: Date, cadence: SubscriptionCadence, ahead: number): Date => {
  const { year, month, day } = spParts(last);
  if (cadence === 'weekly') return spMidnightPlusDays(year, month, day, ahead * DAYS_PER_WEEK);
  if (cadence === 'monthly') return spMidnightOf(year, month + ahead, day);
  return spMidnightOf(year + ahead, month, day);
};

const coverageOf = (last: SuggestionTransaction, { accounts, today }: SuggestionCoverage): Date => {
  const account = accounts.find(({ id }) => id === last.accountId);
  if (account?.dataThrough) return account.dataThrough;
  return today;
};

// Uma falta desmarca a sugestão; na segunda a cobrança acabou e ela some.
export const applyMissingRule = (
  draft: IPendingDraft,
  context: SuggestionCoverage
): ISuggestionDraft[] => {
  const { last, frequency } = draft;
  const coverage = coverageOf(last, context);
  const isOverdue = (ahead: number) => {
    const expected = expectedCharge(last.date, frequency, ahead);
    return daysBetween(expected, coverage) >= SUGGESTION_MISSING_GRACE_DAYS;
  };
  if (isOverdue(SUGGESTION_STOPPED_MISSES)) return [];
  return [{ ...draft, isMissing: isOverdue(1) }];
};
