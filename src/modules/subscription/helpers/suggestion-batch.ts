import type { RecurringTransaction } from '@infra/db/schema.types';
import { recurringTransactionRepository } from '@modules/recurring-transaction';
import { recurrenceKey } from '@modules/transaction';
import type { KeyedRecurrence } from '@modules/transaction';
import type { FromSuggestionItem } from '../subscription.types';

// Reenvio de um lote que deu certo: só vale quando todas as chaves já existem.
export const findStoredBatch = async (
  userId: string,
  items: FromSuggestionItem[]
): Promise<RecurringTransaction[] | null> => {
  const found = await Promise.all(
    items.map(({ idempotencyKey }) =>
      recurringTransactionRepository.findByIdempotencyKey(userId, idempotencyKey)
    )
  );
  const stored = found.filter((recurrence) => recurrence !== null);
  if (stored.length < items.length) return null;
  return stored;
};

export const findRegisteredItem = (
  items: FromSuggestionItem[],
  recurrences: KeyedRecurrence[]
): FromSuggestionItem | null => {
  const registered = new Set(recurrences.map(recurrenceKey));
  const seen = new Set<string>();
  for (const item of items) {
    const id = `${item.type}:${item.key}`;
    if (registered.has(item.key) || seen.has(id)) return item;
    seen.add(id);
  }
  return null;
};
