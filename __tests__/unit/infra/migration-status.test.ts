import { describeMigrationStatus } from '@infra/db/migration-journal.util';

const entries = [
  { tag: '0000_a', when: 100 },
  { tag: '0001_b', when: 200 },
  { tag: '0002_c', when: 300 },
  { tag: '0003_d', when: 400 },
];
const hashes = { '0000_a': 'ha', '0001_b': 'hb', '0002_c': 'hc', '0003_d': 'hd' };

describe('describeMigrationStatus', () => {
  it('lists everything as pending on an empty database', () => {
    const status = describeMigrationStatus(entries, hashes, []);

    expect(status.pending).toEqual(entries);
    expect(status.lastAppliedMillis).toBeNull();
  });

  it('lists only what comes after the last recorded migration', () => {
    const status = describeMigrationStatus(entries, hashes, [
      { hash: 'ha', createdAt: 100 },
      { hash: 'hb', createdAt: 200 },
    ]);

    expect(status.pending.map((entry) => entry.tag)).toEqual(['0002_c', '0003_d']);
    expect(status.skipped).toEqual([]);
  });

  it('flags a migration with no record that the migrator would skip', () => {
    const status = describeMigrationStatus(entries, hashes, [
      { hash: 'ha', createdAt: 100 },
      { hash: 'hc', createdAt: 300 },
    ]);

    expect(status.unrecorded.map((entry) => entry.tag)).toEqual(['0001_b', '0003_d']);
    expect(status.pending.map((entry) => entry.tag)).toEqual(['0003_d']);
    expect(status.skipped.map((entry) => entry.tag)).toEqual(['0001_b']);
  });
});
