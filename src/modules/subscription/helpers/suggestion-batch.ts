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
  const keys = items.map(({ idempotencyKey }) => idempotencyKey);
  const found = await recurringTransactionRepository.findByIdempotencyKeys(userId, keys);
  const byKey = new Map(found.map((recurrence) => [recurrence.idempotencyKey, recurrence]));
  // O banco não garante a ordem: a resposta segue a dos itens.
  const stored = keys.flatMap((key) => {
    const recurrence = byKey.get(key);
    if (!recurrence) return [];
    return [recurrence];
  });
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
