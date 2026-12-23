/**
 * Junta categorias globais com o mesmo nome na mais antiga, antes do índice único da 0031.
 * Move lançamentos, recorrências, orçamentos e preferências para a que fica e apaga as cópias vazias
 * (destrutivo para as cópias). Orçamento ou preferência que o usuário já tem na categoria que fica
 * é descartado em vez de duplicar.
 *
 * Uso: pnpm db:dedupe-global-categories [--confirm --expect-host=<host>]
 * Sem --confirm a limpeza roda e é desfeita: mostra os números, nada é gravado.
 */
import { sql } from 'drizzle-orm';
import type { DbTransaction } from '@modules/financial-period/financial-period.types';
import { exitAfter, runDedupeCli } from './dedupe-runner.util';
import type { IDedupeReport, IGlobalCategoryRow } from './dedupe-runner.types';

async function moveReferences(tx: DbTransaction, fromId: string, keepId: string): Promise<number> {
  const moved = await tx.execute(
    sql`UPDATE transactions SET category_id = ${keepId} WHERE category_id = ${fromId} RETURNING id`
  );
  const movedRecurring = await tx.execute(
    sql`UPDATE recurring_transactions SET category_id = ${keepId} WHERE category_id = ${fromId} RETURNING id`
  );
  await tx.execute(
    sql`DELETE FROM budgets b WHERE b.category_id = ${fromId}
      AND EXISTS (SELECT 1 FROM budgets k WHERE k.user_id = b.user_id AND k.category_id = ${keepId})`
  );
  const movedBudgets = await tx.execute(
    sql`UPDATE budgets SET category_id = ${keepId} WHERE category_id = ${fromId} RETURNING id`
  );
  await tx.execute(
    sql`DELETE FROM user_category_preferences p WHERE p.category_id = ${fromId}
      AND EXISTS (SELECT 1 FROM user_category_preferences k WHERE k.user_id = p.user_id AND k.category_id = ${keepId})`
  );
  const movedPreferences = await tx.execute(
    sql`UPDATE user_category_preferences SET category_id = ${keepId} WHERE category_id = ${fromId} RETURNING id`
  );
  return moved.length + movedRecurring.length + movedBudgets.length + movedPreferences.length;
}

export async function dedupeGlobalCategories(tx: DbTransaction): Promise<IDedupeReport[]> {
  const rows = (await tx.execute(
    sql`SELECT id, lower(name) AS name FROM categories WHERE is_global ORDER BY lower(name), created_at, id`
  )) as unknown as IGlobalCategoryRow[];

  const keepByName = new Map<string, string>();
  const groups = new Set<string>();
  let removed = 0;
  let moved = 0;
  for (const row of rows) {
    const keepId = keepByName.get(row.name);
    if (!keepId) {
      keepByName.set(row.name, row.id);
      continue;
    }
    groups.add(row.name);
    moved += await moveReferences(tx, row.id, keepId);
    await tx.execute(sql`DELETE FROM categories WHERE id = ${row.id}`);
    removed += 1;
  }
  return [
    { label: 'categorias globais apagadas', groups: groups.size, affected: removed },
    { label: 'linhas movidas para a categoria que fica', groups: groups.size, affected: moved },
  ];
}

if (require.main === module) {
  exitAfter(
    runDedupeCli(
      'Junta categorias globais repetidas na mais antiga (as cópias são apagadas).',
      dedupeGlobalCategories
    )
  );
}
