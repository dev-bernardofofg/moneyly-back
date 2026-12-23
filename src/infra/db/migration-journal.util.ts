import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { IMigrationJournal, IMigrationJournalEntry } from './migration-journal.types';

export const MIGRATIONS_DIR = join(__dirname, 'migrations');

export function readMigrationJournal(): IMigrationJournal {
  return JSON.parse(readFileSync(join(MIGRATIONS_DIR, 'meta/_journal.json'), 'utf-8'));
}

// Mesma regra do PgDialect.migrate do drizzle-orm: compara só com o último registro, nunca com o hash.
export function findPendingMigrations(
  entries: IMigrationJournalEntry[],
  lastAppliedMillis: number | null
): IMigrationJournalEntry[] {
  if (lastAppliedMillis === null) return entries;
  return entries.filter((entry) => lastAppliedMillis < entry.when);
}

export function findOutOfOrderEntries(entries: IMigrationJournalEntry[]): string[] {
  const outOfOrder: string[] = [];
  entries.forEach((entry, index) => {
    const previous = entries[index - 1];
    if (previous && entry.when <= previous.when) outOfOrder.push(entry.tag);
  });
  return outOfOrder;
}
