import { daysBetween } from '@core/helpers/dates';
import {
  SUGGESTION_MISSING_GRACE_DAYS,
  SUGGESTION_STOPPED_MISSES,
} from '../subscription.constants';
import type {
  IPendingDraft,
  ISuggestionDraft,
  ISuggestionCoverage,
  SuggestionTransaction,
} from '../subscription.types';
import { addCadence } from './subscription-detector';

const coverageOf = (
  last: SuggestionTransaction,
  { accounts, today }: ISuggestionCoverage
): Date => {
  const account = accounts.find(({ id }) => id === last.accountId);
  if (account?.dataThrough) return account.dataThrough;
  return today;
};

// Uma falta desmarca a sugestão; na segunda a cobrança acabou e ela some.
export const applyMissingRule = (
  draft: IPendingDraft,
  context: ISuggestionCoverage
): ISuggestionDraft[] => {
  const { last, frequency } = draft;
  const coverage = coverageOf(last, context);
  const isOverdue = (ahead: number) => {
    // Sempre a partir da última cobrança: somar de um em um perderia o dia 31 em fevereiro.
    const expected = addCadence(last.date, frequency, ahead);
    return daysBetween(expected, coverage) >= SUGGESTION_MISSING_GRACE_DAYS;
  };
  if (isOverdue(SUGGESTION_STOPPED_MISSES)) return [];
  return [{ ...draft, isMissing: isOverdue(1) }];
};
