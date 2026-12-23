import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MIGRATIONS_DIR } from './migration-journal.constant';
import type {
  IMigrationJournal,
  IMigrationJournalEntry,
  IMigrationRecord,
  IMigrationStatus,
} from './migration-journal.types';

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

// pending: o que o db:migrate aplicaria. unrecorded: sem linha no banco (hash). skipped: sem linha e
// que o migrator NÃO aplicaria, porque o "when" não passa o último registro.
export function describeMigrationStatus(
  entries: IMigrationJournalEntry[],
  hashByTag: Record<string, string>,
  records: IMigrationRecord[]
): IMigrationStatus {
  let lastAppliedMillis: number | null = null;
  for (const record of records) {
    if (lastAppliedMillis === null || record.createdAt > lastAppliedMillis) {
      lastAppliedMillis = record.createdAt;
    }
  }
  const known = new Set(records.map((record) => record.hash));
  const pending = findPendingMigrations(entries, lastAppliedMillis);
  const unrecorded = entries.filter((entry) => !known.has(hashByTag[entry.tag]!));
  const skipped = unrecorded.filter((entry) => !pending.includes(entry));
  return { lastAppliedMillis, pending, unrecorded, skipped };
}
