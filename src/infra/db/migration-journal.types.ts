export interface IMigrationJournalEntry {
  tag: string;
  when: number;
}

export interface IMigrationJournal {
  entries: IMigrationJournalEntry[];
}
