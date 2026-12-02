/** Ordem da ocorrência repetida da mesma chave: 1ª = 1, 2ª = 2... Mantém o id estável ao reimportar. */
export function nextOccurrenceOrder(occurrences: Map<string, number>, key: string): number {
  let order = 1;
  const seen = occurrences.get(key);
  if (seen !== undefined) order = seen + 1;
  occurrences.set(key, order);
  return order;
}
