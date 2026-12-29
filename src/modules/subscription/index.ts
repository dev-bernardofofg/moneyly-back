/**
 * Interface pública do módulo subscription (detector F3 + conversão F10).
 * Router fica fora daqui: overview importa só os helpers e não deve carregar a cadeia de rotas.
 */
export { detectSubscriptionsUseCase } from './use-cases/detect-subscriptions.use-case';
export { convertSubscriptionToRecurringUseCase } from './use-cases/convert-subscription-to-recurring.use-case';
export { createFromSuggestionsUseCase } from './use-cases/create-from-suggestions.use-case';
export { listRecurringSuggestionsUseCase } from './use-cases/list-recurring-suggestions.use-case';
export type {
  ConvertSubscriptionInput,
  FromSuggestionItem,
  RecurringSuggestion,
  SubscriptionCadence,
  SubscriptionCandidate,
  SuggestionInput,
  SuggestionTransaction,
} from './subscription.types';
export { suggestRecurrences } from './helpers/recurring-suggestions';
export * from './helpers/subscription-detector';
