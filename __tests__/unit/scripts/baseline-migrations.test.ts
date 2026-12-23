import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readMigrationJournal } from '../../../src/infra/db/migration-journal.util';
import { MIGRATIONS_DIR } from '../../../src/infra/db/migration-journal.constant';
import {
  deriveSentinels,
  parseBaselineArgs,
  parseSchemaEffects,
} from '../../../src/scripts/baseline-migrations.util';

describe('parseSchemaEffects', () => {
  it('reads tables, columns, indexes and constraints created and dropped', () => {
    const sql = `
CREATE TABLE "accounts" ("id" uuid PRIMARY KEY);
--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN IF NOT EXISTS "account_id" uuid, ADD COLUMN "note" text;
--> statement-breakpoint
ALTER TABLE "users" DROP COLUMN "monthly_income";
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "accounts_user_unique" ON "accounts" ("id");
--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "tx_fk" FOREIGN KEY ("account_id") REFERENCES "accounts"("id");`;

    expect(parseSchemaEffects(sql)).toEqual([
      { kind: 'table', table: 'accounts', name: 'accounts', exists: true },
      { kind: 'column', table: 'transactions', name: 'account_id', exists: true },
      { kind: 'column', table: 'transactions', name: 'note', exists: true },
      { kind: 'column', table: 'users', name: 'monthly_income', exists: false },
      { kind: 'index', table: 'accounts', name: 'accounts_user_unique', exists: true },
      { kind: 'constraint', table: 'transactions', name: 'tx_fk', exists: true },
    ]);
  });

  it('reads a constraint added inside a guarded DO block', () => {
    const sql = `DO $$
BEGIN
  IF NOT EXISTS (SELECT 1) THEN
    ALTER TABLE "transfers" ADD CONSTRAINT "transfers_amount_check" CHECK ("amount" > 0) NOT VALID;
  END IF;
END $$;`;

    expect(parseSchemaEffects(sql)).toEqual([
      { kind: 'constraint', table: 'transfers', name: 'transfers_amount_check', exists: true },
    ]);
  });
});

describe('deriveSentinels', () => {
  it('ignores an object that a later migration removes', () => {
    const result = deriveSentinels([
      { tag: '0000_a', sql: 'CREATE TABLE "t" ("a" int);\nALTER TABLE "t" ADD COLUMN "old" int;' },
      { tag: '0001_b', sql: 'ALTER TABLE "t" DROP COLUMN "old";' },
    ]);

    expect(result[0]!.sentinels.map((s) => s.name)).toEqual(['t']);
    expect(result[1]!.sentinels).toEqual([
      { kind: 'column', table: 't', name: 'old', exists: false },
    ]);
  });

  it('derives a check for every migration in the journal except the type conversion of 0012', () => {
    const sources = readMigrationJournal().entries.map((entry) => ({
      tag: entry.tag,
      sql: readFileSync(join(MIGRATIONS_DIR, `${entry.tag}.sql`), 'utf-8'),
    }));

    const unverifiable = deriveSentinels(sources)
      .filter((item) => item.sentinels.length === 0)
      .map((item) => item.tag);

    // 0012 só troca o tipo de colunas que já existiam: nada que se confirme só por existência.
    expect(unverifiable).toEqual(['0012_money_in_cents']);
  });
});

describe('parseBaselineArgs', () => {
  it('defaults to a dry run', () => {
    expect(parseBaselineArgs([])).toEqual({ confirm: false, allowUnverified: false });
  });

  it('accepts --confirm and --allow-unverified', () => {
    expect(parseBaselineArgs(['--confirm', '--allow-unverified'])).toEqual({
      confirm: true,
      allowUnverified: true,
    });
  });

  it('rejects an unknown flag', () => {
    expect(() => parseBaselineArgs(['--force'])).toThrow('Uso:');
  });
});
