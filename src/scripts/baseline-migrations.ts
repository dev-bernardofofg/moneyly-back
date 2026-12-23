// Registra em drizzle.__drizzle_migrations migrations que o banco JÁ tem, sem rodar o SQL.
// Só serve para banco cujo schema foi criado fora do migrator (drizzle-kit push, SQL à mão).
//
// Ensaio por padrão: mostra o banco, o que seria registrado e se o schema de cada migration
// existe de fato. Só grava com --confirm, numa transação, e só se toda checagem passar:
// registrar uma migration que o banco não tem faz o próximo db:migrate dizer "nada a fazer"
// com o schema incompleto.
//
// Uso: pnpm db:baseline [--confirm] [--allow-unverified]
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import postgres from 'postgres';
import 'dotenv/config';
import { readMigrationJournal } from '../infra/db/migration-journal.util';
import { MIGRATIONS_DIR } from '../infra/db/migration-journal.constant';
import type {
  IBaselinePlanItem,
  IMigrationSentinels,
  ISchemaEffect,
  ISentinelFailure,
  IMigrationHashRow,
} from './baseline-migrations.types';
import { deriveSentinels, parseBaselineArgs } from './baseline-migrations.util';

const EXISTENCE_QUERIES: Record<
  ISchemaEffect['kind'],
  (sql: postgres.Sql, e: ISchemaEffect) => Promise<boolean>
> = {
  table: async (sql, effect) => {
    const rows = await sql`
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = ${effect.name}`;
    return rows.length > 0;
  },
  column: async (sql, effect) => {
    const rows = await sql`
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = ${effect.table} AND column_name = ${effect.name}`;
    return rows.length > 0;
  },
  index: async (sql, effect) => {
    const rows = await sql`
      SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = ${effect.name}`;
    return rows.length > 0;
  },
  constraint: async (sql, effect) => {
    const rows = await sql`
      SELECT 1 FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace
      WHERE n.nspname = 'public' AND c.conname = ${effect.name}`;
    return rows.length > 0;
  },
};

export async function findSentinelFailures(
  sql: postgres.Sql,
  items: IMigrationSentinels[]
): Promise<ISentinelFailure[]> {
  const failures: ISentinelFailure[] = [];
  for (const item of items) {
    for (const sentinel of item.sentinels) {
      const present = await EXISTENCE_QUERIES[sentinel.kind](sql, sentinel);
      if (present !== sentinel.exists) failures.push({ tag: item.tag, sentinel });
    }
  }
  return failures;
}

function describeTarget(url: string): string {
  const parsed = new URL(url);
  return `${parsed.host}${parsed.pathname}`;
}

async function main() {
  const args = parseBaselineArgs(process.argv.slice(2));
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL ausente');
  console.log(`Banco: ${describeTarget(url)}`);

  const { entries } = readMigrationJournal();
  const sources = entries.map((entry) => ({
    tag: entry.tag,
    sql: readFileSync(join(MIGRATIONS_DIR, `${entry.tag}.sql`), 'utf-8'),
  }));
  const sentinelsByTag = new Map(deriveSentinels(sources).map((item) => [item.tag, item]));

  const sql = postgres(url, { max: 1 });
  try {
    // Ensaio não cria nada: sem a tabela de controle, nenhuma migration está registrada.
    const [control] = await sql`SELECT to_regclass('drizzle.__drizzle_migrations') AS name`;
    let existing: IMigrationHashRow[] = [];
    if (control!.name !== null) {
      existing = await sql<IMigrationHashRow[]>`SELECT hash FROM drizzle.__drizzle_migrations`;
    }
    const known = new Set(existing.map((row) => row.hash));

    const plan: IBaselinePlanItem[] = entries.map((entry, index) => {
      const hash = crypto.createHash('sha256').update(sources[index]!.sql).digest('hex');
      return { tag: entry.tag, hash, when: entry.when, registered: known.has(hash) };
    });
    const pending = plan.filter((item) => !item.registered);
    const pendingSentinels = pending.map((item) => sentinelsByTag.get(item.tag)!);

    console.log(
      `Journal: ${entries.length} migrations, ${pending.length} sem registro neste banco.`
    );
    for (const item of plan)
      console.log(`  ${item.registered ? 'registrada ' : 'SEM REGISTRO'} ${item.tag}`);

    const failures = await findSentinelFailures(sql, pendingSentinels);
    const unverifiable = pendingSentinels.filter((item) => item.sentinels.length === 0);
    for (const { tag, sentinel } of failures) {
      const wanted = sentinel.exists ? 'deveria existir' : 'não deveria existir';
      console.log(`  FALTA ${tag}: ${sentinel.kind} "${sentinel.name}" ${wanted}`);
    }
    for (const { tag } of unverifiable)
      console.log(`  NÃO VERIFICÁVEL ${tag}: sem objeto novo para conferir`);

    const blocked = failures.length > 0 || (unverifiable.length > 0 && !args.allowUnverified);
    if (blocked) {
      process.exitCode = 1;
      console.log(
        'Nada foi registrado: o schema não confere com o journal (ou há migration não verificável).'
      );
      if (unverifiable.length > 0 && !args.allowUnverified) {
        console.log('Confira à mão as não verificáveis e rode de novo com --allow-unverified.');
      }
      return;
    }
    if (pending.length === 0) {
      console.log('Nada a registrar.');
      return;
    }
    if (!args.confirm) {
      console.log('Nada foi alterado. Rode com --confirm para registrar.');
      return;
    }

    await sql.begin(async (tx) => {
      await tx`CREATE SCHEMA IF NOT EXISTS drizzle`;
      await tx`
        CREATE TABLE IF NOT EXISTS drizzle.__drizzle_migrations (
          id SERIAL PRIMARY KEY,
          hash text NOT NULL,
          created_at bigint
        )
      `;
      for (const item of pending) {
        await tx`
          INSERT INTO drizzle.__drizzle_migrations ("hash", "created_at")
          VALUES (${item.hash}, ${item.when})
        `;
      }
    });
    console.log(`Registradas ${pending.length} migration(s).`);
  } finally {
    await sql.end();
  }
}

// Importar o módulo (testes) não pode executar o script.
if (require.main === module) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
