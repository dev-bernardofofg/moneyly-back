import type { Account } from '@infra/db/schema.types';
import type { RecurringSuggestion } from '../subscription.types';

// Conta desativada responde 404 no cadastro e derrubaria o lote inteiro.
export const moveToActiveAccount = (
  suggestions: RecurringSuggestion[],
  activeAccounts: Pick<Account, 'id'>[],
  defaultAccountId: string
): RecurringSuggestion[] => {
  const activeIds = new Set(activeAccounts.map(({ id }) => id));
  return suggestions.map((suggestion) => {
    if (activeIds.has(suggestion.accountId)) return suggestion;
    return { ...suggestion, accountId: defaultAccountId };
  });
};
