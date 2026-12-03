export interface JournalEntry {
  tag: string;
  when: number;
}

export interface MigrationJournal {
  entries: JournalEntry[];
}

export interface MigrationHashRow {
  hash: string;
}
