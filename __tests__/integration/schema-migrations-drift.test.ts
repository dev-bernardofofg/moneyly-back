import { getTableName, is, sql } from 'drizzle-orm';
import { PgTable, getTableConfig } from 'drizzle-orm/pg-core';
import { db } from '@infra/db';
import * as schema from '@infra/db/schema';
import type {
  IDbColumnRow,
  IDbConstraintRow,
  IDbConstraintNameRow,
} from '../setup/schema-drift.types';

// O globalSetup aplica as migrations: aqui o banco é o resultado delas e o schema.ts é o que o código espera.
const tables: PgTable[] = [];
Object.values(schema).forEach((value) => {
  if (is(value, PgTable)) tables.push(value);
});

const normalizeType = (type: string) =>
  type
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(', ', ',')
    .replace(/^timestamp$/, 'timestamp without time zone')
    .replace(/^varchar/, 'character varying')
    .replace(/^serial$/, 'integer');

const normalizeFk = (definition: string) =>
  definition
    .toLowerCase()
    .replace(/ not valid$/, '')
    .replace(/ on delete no action/, '')
    .replace(/ on update no action/, '')
    .replace(/\s+/g, ' ')
    .replace(/ ?, ?/g, ',')
    .replace(/references public\./, 'references ')
    .replace(' (', '(')
    .replace('key (', 'key(');

const normalizeUnique = (definition: string) =>
  definition.toLowerCase().replace(/\s+/g, ' ').replace(/ ?, ?/g, ',').replace(' (', '(');

describe('schema.ts against the migrations', () => {
  it('declares tables', () => {
    expect(tables.length).toBeGreaterThan(0);
  });

  it('has no table in the database that schema.ts does not declare', async () => {
    const rows = (await db.execute(
      sql`SELECT table_name AS name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`
    )) as unknown as { name: string }[];

    const inDb = rows.map((row) => row.name).sort();
    const inSchema = tables.map((table) => getTableName(table)).sort();

    expect(inDb).toEqual(inSchema);
  });

  it.each(tables.map((table) => [getTableName(table), table] as const))(
    'matches columns, types and nullability of %s',
    async (name, table) => {
      const rows = (await db.execute(sql`
        SELECT a.attname AS name, format_type(a.atttypid, a.atttypmod) AS type, a.attnotnull AS "notNull"
        FROM pg_attribute a
        WHERE a.attrelid = ('public.' || quote_ident(${name}))::regclass
          AND a.attnum > 0 AND NOT a.attisdropped
      `)) as unknown as IDbColumnRow[];

      const fromDb = Object.fromEntries(
        rows.map((row) => [row.name, { type: normalizeType(row.type), notNull: row.notNull }])
      );
      const fromSchema = Object.fromEntries(
        getTableConfig(table).columns.map((column) => [
          column.name,
          { type: normalizeType(column.getSQLType()), notNull: column.notNull },
        ])
      );

      expect(fromDb).toEqual(fromSchema);
    }
  );

  it.each(tables.map((table) => [getTableName(table), table] as const))(
    'matches foreign keys, uniques, checks and indexes of %s',
    async (name, table) => {
      const config = getTableConfig(table);
      const rows = (await db.execute(sql`
        SELECT contype AS kind, conname AS name, pg_get_constraintdef(oid) AS definition
        FROM pg_constraint
        WHERE conrelid = ('public.' || quote_ident(${name}))::regclass AND contype IN ('f', 'u', 'c')
      `)) as unknown as IDbConstraintRow[];
      const indexRows = (await db.execute(sql`
        SELECT indexname AS name FROM pg_indexes
        WHERE schemaname = 'public' AND tablename = ${name}
          AND indexname NOT IN (SELECT conname FROM pg_constraint)
          AND indexname NOT LIKE '%\_pkey'
      `)) as unknown as IDbConstraintNameRow[];

      // Nome de FK e de unique varia entre migration escrita à mão e a gerada pelo drizzle-kit; o que importa é a definição.
      const fromDb = {
        foreignKeys: rows
          .filter((row) => row.kind === 'f')
          .map((row) => normalizeFk(row.definition)),
        uniques: rows
          .filter((row) => row.kind === 'u')
          .map((row) => normalizeUnique(row.definition)),
        checks: rows.filter((row) => row.kind === 'c').map((row) => row.name),
        indexes: indexRows.map((row) => row.name),
      };
      const fromSchema = {
        foreignKeys: config.foreignKeys.map((fk) => {
          const reference = fk.reference();
          const columns = reference.columns.map((column) => column.name).join(',');
          const foreign = reference.foreignColumns.map((column) => column.name).join(',');
          const action =
            fk.onDelete && fk.onDelete !== 'no action' ? ` on delete ${fk.onDelete}` : '';
          return `foreign key(${columns}) references ${getTableName(reference.foreignTable)}(${foreign})${action}`;
        }),
        uniques: [
          ...config.uniqueConstraints.map(
            (unique) => `unique(${unique.columns.map((c) => c.name).join(',')})`
          ),
          ...config.columns
            .filter((column) => column.isUnique)
            .map((column) => `unique(${column.name})`),
        ],
        checks: config.checks.map((check) => check.name),
        indexes: config.indexes.map((index) => index.config.name as string),
      };

      expect({
        foreignKeys: fromDb.foreignKeys.sort(),
        uniques: fromDb.uniques.sort(),
        checks: fromDb.checks.sort(),
        indexes: fromDb.indexes.sort(),
      }).toEqual({
        foreignKeys: fromSchema.foreignKeys.sort(),
        uniques: fromSchema.uniques.sort(),
        checks: fromSchema.checks.sort(),
        indexes: fromSchema.indexes.sort(),
      });
    }
  );
});
