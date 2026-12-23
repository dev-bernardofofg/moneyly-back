export interface IMigrationJournalEntry {
  tag: string;
  when: number;
}

export interface IMigrationJournal {
  entries: IMigrationJournalEntry[];
}

export interface IMigrationRecord {
  hash: string;
  createdAt: number;
}

export interface IMigrationStatus {
  lastAppliedMillis: number | null;
  pending: IMigrationJournalEntry[];
  unrecorded: IMigrationJournalEntry[];
  skipped: IMigrationJournalEntry[];
}

export interface IMigrationRecordRow {
  hash: string;
  created_at: string | null;
}
