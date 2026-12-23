import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import postgres from 'postgres';
import { readMigrationJournal } from '../../src/infra/db/migration-journal.util';
import { MIGRATIONS_DIR } from '../../src/infra/db/migration-journal.constant';
import { findSentinelFailures } from '../../src/scripts/baseline-migrations';
import { deriveSentinels } from '../../src/scripts/baseline-migrations.util';

describe('baseline sentinels against a fully migrated database', () => {
  const client = postgres(process.env.DATABASE_URL!, { max: 1 });

  afterAll(async () => {
    await client.end();
  });

  it('finds every object the journal says exists', async () => {
    const sources = readMigrationJournal().entries.map((entry) => ({
      tag: entry.tag,
      sql: readFileSync(join(MIGRATIONS_DIR, `${entry.tag}.sql`), 'utf-8'),
    }));

    const failures = await findSentinelFailures(client, deriveSentinels(sources));

    expect(failures).toEqual([]);
  });

  it('reports a missing object', async () => {
    const failures = await findSentinelFailures(client, [
      {
        tag: '9999_fake',
        sentinels: [{ kind: 'table', table: 'ghost', name: 'ghost', exists: true }],
      },
    ]);

    expect(failures).toHaveLength(1);
    expect(failures[0]!.tag).toBe('9999_fake');
  });
});
