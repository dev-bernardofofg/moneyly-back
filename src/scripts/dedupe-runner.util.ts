import { TransactionRollbackError } from 'drizzle-orm';
import { db, disconnectDB } from '@infra/db';
import { assertExpectedHost, readExpectedHost } from './expected-host.util';
import type { DedupeWork, IDedupeHolder, IDedupeReport } from './dedupe-runner.types';

// Sem confirm a limpeza roda inteira e é desfeita: mostra os números e nada é gravado.
export async function executeDedupe(work: DedupeWork, confirm: boolean): Promise<IDedupeReport[]> {
  const holder: IDedupeHolder = { reports: null };
  try {
    await db.transaction(async (tx) => {
      holder.reports = await work(tx);
      if (!confirm) tx.rollback();
    });
  } catch (error) {
    if (!(error instanceof TransactionRollbackError) || holder.reports === null) throw error;
  }
  return holder.reports!;
}

function describeTarget(): string {
  let databaseUrl = '';
  if (process.env.DATABASE_URL != null) databaseUrl = process.env.DATABASE_URL;
  const url = new URL(databaseUrl);
  return `${url.host}${url.pathname}`;
}

export async function runDedupeCli(usage: string, work: DedupeWork): Promise<void> {
  const args = process.argv.slice(2);
  const confirm = args.includes('--confirm');
  console.log(`Banco: ${describeTarget()}`);
  console.log(usage);
  if (confirm) assertExpectedHost(process.env.DATABASE_URL || '', readExpectedHost(args));

  const reports = await executeDedupe(work, confirm);
  for (const report of reports) {
    console.log(`${report.label}: ${report.groups} grupo(s), ${report.affected} linha(s)`);
  }
  if (confirm) console.log('Limpeza gravada.');
  else console.log('Nada foi alterado. Rode com --confirm --expect-host=<host> para gravar.');
}

export function exitAfter(run: Promise<void>): void {
  run
    .catch((error) => {
      console.error(error instanceof Error ? error.message : error);
      process.exitCode = 1;
    })
    .finally(() => disconnectDB());
}
