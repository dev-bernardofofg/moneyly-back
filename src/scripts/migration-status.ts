// Somente leitura: mostra o banco alvo, a última migration registrada e o que o `db:migrate`
// aplicaria. Rode antes de publicar uma release com migration.
// Uso: pnpm db:status [--check]   (--check sai com código 1 se houver migration pendente)
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import postgres from 'postgres';
import 'dotenv/config';
import { describeMigrationStatus, readMigrationJournal } from '../infra/db/migration-journal.util';
import { MIGRATIONS_DIR } from '../infra/db/migration-journal.constant';
import type { IMigrationRecord, IMigrationRecordRow } from '../infra/db/migration-journal.types';

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL ausente');
  const parsed = new URL(url);
  console.log(`Banco: ${parsed.host}${parsed.pathname}`);

  const { entries } = readMigrationJournal();
  const hashByTag: Record<string, string> = {};
  for (const entry of entries) {
    const content = readFileSync(join(MIGRATIONS_DIR, `${entry.tag}.sql`), 'utf-8');
    hashByTag[entry.tag] = crypto.createHash('sha256').update(content).digest('hex');
  }

  const sql = postgres(url, { max: 1 });
  try {
    const [control] = await sql`SELECT to_regclass('drizzle.__drizzle_migrations') AS name`;
    let rows: IMigrationRecordRow[] = [];
    if (control!.name !== null) {
      rows = await sql<
        IMigrationRecordRow[]
      >`SELECT hash, created_at FROM drizzle.__drizzle_migrations`;
    }
    const records: IMigrationRecord[] = rows.map((row) => ({
      hash: row.hash,
      createdAt: Number(row.created_at),
    }));

    const status = describeMigrationStatus(entries, hashByTag, records);
    console.log(`Registros no banco: ${records.length} de ${entries.length} no journal`);
    console.log(`Pendentes para o db:migrate: ${status.pending.length}`);
    for (const entry of status.pending) console.log(`  ${entry.tag}`);
    console.log(`Sem registro por hash: ${status.unrecorded.length}`);
    for (const entry of status.unrecorded) console.log(`  ${entry.tag}`);
    if (status.skipped.length > 0) {
      console.log(
        'ATENÇÃO: o db:migrate NÃO aplica estas (sem registro e "when" já ultrapassado):'
      );
      for (const entry of status.skipped) console.log(`  ${entry.tag}`);
    }
    if (process.argv.includes('--check') && status.pending.length > 0) process.exitCode = 1;
  } finally {
    await sql.end();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
