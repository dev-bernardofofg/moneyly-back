import type { Account, RecurringTransaction } from '@infra/db/schema.types';
import type { KeyedRecurrence, TransactionWithCategory } from '@modules/transaction';
import type { fromSuggestionsSchema } from '@modules/recurring-transaction';
import type { z } from 'zod';

export type FromSuggestionItem = z.infer<typeof fromSuggestionsSchema>['items'][number];

export type SubscriptionCadence = 'weekly' | 'monthly' | 'yearly';

export interface SubscriptionCandidate {
  title: string;
  categoryId: string;
  categoryName: string;
  averageAmount: number;
  occurrences: number;
  cadence: SubscriptionCadence;
  firstDate: string;
  lastDate: string;
  nextEstimatedDate: string;
  monthlyCost: number;
}

export interface ConvertSubscriptionInput {
  title: string;
  amount: number;
  categoryId: string;
  cadence: SubscriptionCadence;
  nextEstimatedDate: Date;
  description?: string;
  idempotencyKey?: string;
}

export interface TitledRecurrence {
  title: string;
}

export interface SuggestionTransaction extends TransactionWithCategory {
  externalId: string | null;
  titleEdited: boolean;
}

export interface RecurringSuggestion {
  key: string;
  type: RecurringTransaction['type'];
  title: string;
  amount: number;
  minAmount: number;
  maxAmount: number;
  categoryId: string;
  accountId: string;
  frequency: SubscriptionCadence;
  dayOfMonth: number | null;
  dayOfWeek: number | null;
  occurrences: number;
  lastDate: string;
  isMissing: boolean;
  isSuggested: boolean;
}

export interface SuggestionInput {
  transactions: SuggestionTransaction[];
  // Ativas e pausadas.
  recurrences: KeyedRecurrence[];
  accounts: Pick<Account, 'id' | 'dataThrough'>[];
  // Meia-noite de São Paulo.
  today: Date;
}

export interface ISuggestionGroup {
  key: string;
  type: RecurringTransaction['type'];
  rows: SuggestionTransaction[];
  // Todos os lançamentos do tipo e da chave, inclusive os que não viram sugestão.
  total: number;
}

export interface ISuggestionAmounts {
  amount: number;
  minAmount: number;
  maxAmount: number;
}

export interface ISuggestionDraft extends ISuggestionAmounts {
  frequency: SubscriptionCadence;
  occurrences: number;
  last: SuggestionTransaction;
  isMissing: boolean;
}

export type IPendingDraft = Omit<ISuggestionDraft, 'isMissing'>;

export type ISuggestionCoverage = Pick<SuggestionInput, 'accounts' | 'today'>;
