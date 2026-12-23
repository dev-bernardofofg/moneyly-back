import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { sql } from 'drizzle-orm';
import { db } from '@infra/db';
import { MIGRATIONS_DIR } from '@infra/db/migration-journal.constant';

const STATEMENT_BREAKPOINT = '--> statement-breakpoint';

// Reaplica o arquivo da migration como o dono faria à mão depois da limpeza.
export const runMigrationFile = async (tag: string): Promise<void> => {
  const content = readFileSync(join(MIGRATIONS_DIR, `${tag}.sql`), 'utf-8');
  for (const statement of content.split(STATEMENT_BREAKPOINT)) {
    await db.execute(sql.raw(statement));
  }
};

export const indexExists = async (name: string): Promise<boolean> => {
  const rows = await db.execute(
    sql`SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = ${name}`
  );
  return rows.length > 0;
};

export const constraintExists = async (name: string): Promise<boolean> => {
  const rows = await db.execute(sql`SELECT 1 FROM pg_constraint WHERE conname = ${name}`);
  return rows.length > 0;
};
