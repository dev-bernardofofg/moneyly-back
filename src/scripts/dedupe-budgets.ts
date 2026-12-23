/**
 * Remove orçamentos e preferências de categoria duplicados por (usuário, categoria), antes do
 * índice único da 0029. Fica a linha atualizada por último; as outras são apagadas (destrutivo).
 *
 * Uso: pnpm db:dedupe-budgets [--confirm --expect-host=<host>]
 * Sem --confirm a limpeza roda e é desfeita: mostra os números, nada é gravado.
 */
import { sql } from 'drizzle-orm';
import type { DbTransaction } from '@modules/financial-period/financial-period.types';
import { exitAfter, runDedupeCli } from './dedupe-runner.util';
import type { IDedupeReport, IGroupCountRow } from './dedupe-runner.types';

const countGroups = async (tx: DbTransaction, table: string): Promise<number> => {
  const rows = (await tx.execute(
    sql`SELECT count(*)::text AS total FROM (
      SELECT 1 FROM ${sql.identifier(table)} GROUP BY user_id, category_id HAVING count(*) > 1
    ) d`
  )) as unknown as IGroupCountRow[];
  return Number(rows[0]!.total);
};

const removeExtras = async (tx: DbTransaction, table: string): Promise<IDedupeReport> => {
  const groups = await countGroups(tx, table);
  const removed = await tx.execute(
    sql`DELETE FROM ${sql.identifier(table)} t USING (
      SELECT id, row_number() OVER (
        PARTITION BY user_id, category_id ORDER BY updated_at DESC, created_at DESC, id
      ) AS position
      FROM ${sql.identifier(table)}
    ) ranked
    WHERE t.id = ranked.id AND ranked.position > 1
    RETURNING t.id`
  );
  return { label: table, groups, affected: removed.length };
};

export const dedupeBudgets = async (tx: DbTransaction): Promise<IDedupeReport[]> => [
  await removeExtras(tx, 'budgets'),
  await removeExtras(tx, 'user_category_preferences'),
];

if (require.main === module) {
  exitAfter(
    runDedupeCli('Apaga orçamentos e preferências duplicados (fica o mais recente).', dedupeBudgets)
  );
}
