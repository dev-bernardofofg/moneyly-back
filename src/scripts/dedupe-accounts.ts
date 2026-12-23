/**
 * Renomeia contas ativas repetidas do mesmo usuário ("Nubank" vira "Nubank (2)"), antes do índice
 * único por nome da 0031. Nada é apagado: a conta mais antiga (a padrão primeiro) fica com o nome.
 *
 * Uso: pnpm db:dedupe-accounts [--confirm --expect-host=<host>]
 * Sem --confirm a limpeza roda e é desfeita: mostra os números, nada é gravado.
 */
import { sql } from 'drizzle-orm';
import type { DbTransaction } from '@modules/financial-period/financial-period.types';
import { exitAfter, runDedupeCli } from './dedupe-runner.util';
import type { IDedupeReport, IDuplicateAccountRow } from './dedupe-runner.types';

export async function dedupeAccounts(tx: DbTransaction): Promise<IDedupeReport[]> {
  const rows = (await tx.execute(
    sql`SELECT id, user_id, name FROM accounts
      WHERE is_active
      ORDER BY user_id, lower(name), is_default DESC, created_at, id`
  )) as unknown as IDuplicateAccountRow[];

  const taken = new Set(rows.map((row) => `${row.user_id}:${row.name.toLowerCase()}`));
  const seen = new Set<string>();
  const groups = new Set<string>();
  let renamed = 0;
  for (const row of rows) {
    const key = `${row.user_id}:${row.name.toLowerCase()}`;
    if (!seen.has(key)) {
      seen.add(key);
      continue;
    }
    groups.add(key);
    let copy = 2;
    while (taken.has(`${row.user_id}:${row.name.toLowerCase()} (${copy})`)) copy += 1;
    const name = `${row.name} (${copy})`;
    taken.add(`${row.user_id}:${name.toLowerCase()}`);
    await tx.execute(
      sql`UPDATE accounts SET name = ${name}, updated_at = now() WHERE id = ${row.id}`
    );
    renamed += 1;
  }
  return [{ label: 'accounts renomeadas', groups: groups.size, affected: renamed }];
}

if (require.main === module) {
  exitAfter(
    runDedupeCli('Renomeia contas ativas com nome repetido (nada é apagado).', dedupeAccounts)
  );
}
