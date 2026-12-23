/**
 * Converte em transferência as transações de caixinha já importadas de UM usuário (destrutivo).
 * "Aplicação RDB" vira dinheiro guardado (conta → caixinha); "Resgate RDB", dinheiro resgatado.
 *
 * Uso: pnpm db:convert-savings <email> [--confirm --expect-host=<host>]
 * Sem --confirm a conversão roda e é desfeita: mostra os números e confere o saldo, nada é gravado.
 * Faça backup antes de confirmar e crie a caixinha pelo app antes de rodar.
 */
import { and, eq, gt, inArray, isNotNull, sql, TransactionRollbackError } from 'drizzle-orm';
import { assertExpectedHost, readExpectedHost } from './expected-host.util';
import { db, disconnectDB } from '@infra/db';
import { accounts, billPaymentOutflows, transactions, transfers, users } from '@infra/db/schema';
import type { Account } from '@infra/db/schema.types';
import {
  SAVINGS_DEPOSIT_TITLE,
  SAVINGS_WITHDRAW_TITLE,
} from '@modules/transaction/transaction.constants';
import type {
  ConvertOptions,
  ConvertResult,
  DbTransaction,
  SavingsCandidate,
} from './convert-savings-moves.types';

const NUBANK_STATEMENT_PREFIX = 'nubank:conta:';

const normalize = (value: string) => value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const DEPOSIT_TITLES = ['aplicacao rdb', normalize(SAVINGS_DEPOSIT_TITLE)];
const WITHDRAW_TITLES = ['resgate rdb', normalize(SAVINGS_WITHDRAW_TITLE)];

// Mesma fórmula de GET /accounts: saldo inicial mais o que veio depois da data do saldo.
async function balanceOf(tx: DbTransaction, account: Account): Promise<number | null> {
  const since = account.openingBalanceDate;
  if (!since) return null;

  const [signed] = await tx
    .select({
      total: sql<string>`coalesce(sum(case when ${transactions.type} = 'income' then ${transactions.amount} else -${transactions.amount} end), 0)`,
    })
    .from(transactions)
    .where(and(eq(transactions.accountId, account.id), gt(transactions.date, since)));
  const [incoming] = await tx
    .select({ total: sql<string>`coalesce(sum(${transfers.amount}), 0)` })
    .from(transfers)
    .where(and(eq(transfers.toAccountId, account.id), gt(transfers.date, since)));
  const [outgoing] = await tx
    .select({ total: sql<string>`coalesce(sum(${transfers.amount}), 0)` })
    .from(transfers)
    .where(and(eq(transfers.fromAccountId, account.id), gt(transfers.date, since)));
  const [bills] = await tx
    .select({ total: sql<string>`coalesce(sum(${billPaymentOutflows.amount}), 0)` })
    .from(billPaymentOutflows)
    .where(and(eq(billPaymentOutflows.accountId, account.id), gt(billPaymentOutflows.date, since)));

  return (
    account.openingBalance +
    Number(signed?.total) +
    Number(incoming?.total) -
    Number(outgoing?.total) -
    Number(bills?.total)
  );
}

async function convert(tx: DbTransaction, email: string): Promise<ConvertResult> {
  const [user] = await tx.select({ id: users.id }).from(users).where(eq(users.email, email));
  if (!user) throw new Error(`Usuário não encontrado: ${email}`);

  const active = await tx
    .select()
    .from(accounts)
    .where(and(eq(accounts.userId, user.id), eq(accounts.isActive, true)));
  const origins = active.filter(
    (account) =>
      account.type === 'checking' &&
      account.statementKey != null &&
      account.statementKey.startsWith(NUBANK_STATEMENT_PREFIX)
  );
  const savingsAccounts = active.filter((account) => account.type === 'savings');
  if (origins.length !== 1) {
    throw new Error(`Esperava 1 conta Nubank ativa, achei ${origins.length}`);
  }
  if (savingsAccounts.length !== 1) {
    throw new Error(
      `Esperava 1 caixinha ativa, achei ${savingsAccounts.length}. Crie a caixinha pelo app antes.`
    );
  }
  const origin = origins[0]!;
  const savings = savingsAccounts[0]!;

  const rows = await tx
    .select({
      id: transactions.id,
      type: transactions.type,
      title: transactions.title,
      amount: transactions.amount,
      date: transactions.date,
      externalId: transactions.externalId,
      recurringTransactionId: transactions.recurringTransactionId,
      overtimeRecordId: transactions.overtimeRecordId,
    })
    .from(transactions)
    .where(and(eq(transactions.accountId, origin.id), isNotNull(transactions.externalId)));

  const deposits: SavingsCandidate[] = [];
  const withdrawals: SavingsCandidate[] = [];
  for (const row of rows) {
    const title = normalize(row.title);
    const isDeposit = row.type === 'expense' && DEPOSIT_TITLES.includes(title);
    const isWithdrawal = row.type === 'income' && WITHDRAW_TITLES.includes(title);
    if (!isDeposit && !isWithdrawal) continue;
    if (row.recurringTransactionId != null || row.overtimeRecordId != null) {
      throw new Error(`A transação ${row.id} está ligada a uma recorrente ou hora extra`);
    }
    const candidate: SavingsCandidate = {
      id: row.id,
      type: row.type,
      amount: row.amount,
      date: row.date,
      externalId: row.externalId!,
    };
    if (isDeposit) deposits.push(candidate);
    else withdrawals.push(candidate);
  }

  const balanceBefore = await balanceOf(tx, origin);

  const ids = [...deposits, ...withdrawals].map((candidate) => candidate.id);
  if (ids.length > 0) {
    // Apaga antes de criar: o external_id da transação passa para a transferência.
    await tx.delete(transactions).where(inArray(transactions.id, ids));
    await tx.insert(transfers).values([
      ...deposits.map((candidate) => ({
        userId: user.id,
        fromAccountId: origin.id,
        toAccountId: savings.id,
        amount: candidate.amount,
        date: candidate.date,
        description: null,
        fromExternalId: candidate.externalId,
        toExternalId: null,
      })),
      ...withdrawals.map((candidate) => ({
        userId: user.id,
        fromAccountId: savings.id,
        toAccountId: origin.id,
        amount: candidate.amount,
        date: candidate.date,
        description: null,
        fromExternalId: null,
        toExternalId: candidate.externalId,
      })),
    ]);
  }

  // Trocar transação por transferência de mesmo valor e sentido não muda o saldo da conta.
  const balanceAfter = await balanceOf(tx, origin);
  if (balanceBefore !== balanceAfter) {
    throw new Error(`O saldo da conta mudaria de ${balanceBefore} para ${balanceAfter}`);
  }

  const sum = (list: SavingsCandidate[]) => list.reduce((total, row) => total + row.amount, 0);
  return {
    deposits: deposits.length,
    depositsTotal: sum(deposits),
    withdrawals: withdrawals.length,
    withdrawalsTotal: sum(withdrawals),
    balanceBefore,
    balanceAfter,
  };
}

export async function convertSavingsMoves(
  email: string,
  options: ConvertOptions
): Promise<ConvertResult> {
  const holder: { result?: ConvertResult } = {};
  try {
    await db.transaction(async (tx) => {
      holder.result = await convert(tx, email);
      // Simulação: desfaz tudo e só devolve os números.
      if (!options.confirm) tx.rollback();
    });
  } catch (error) {
    if (!(error instanceof TransactionRollbackError) || holder.result === undefined) throw error;
  }
  return holder.result!;
}

function describeTarget(): string {
  let databaseUrl = '';
  if (process.env.DATABASE_URL != null) databaseUrl = process.env.DATABASE_URL;
  const url = new URL(databaseUrl);
  return `${url.host}${url.pathname}`;
}

const money = (cents: number) => (cents / 100).toFixed(2);

async function main() {
  const args = process.argv.slice(2);
  const confirm = args.includes('--confirm');
  const email = args.find((arg) => !arg.startsWith('--'));
  if (!email)
    throw new Error('Uso: pnpm db:convert-savings <email> [--confirm --expect-host=<host>]');

  console.log(`Banco: ${describeTarget()}`);
  if (confirm) assertExpectedHost(process.env.DATABASE_URL || '', readExpectedHost(args));
  const result = await convertSavingsMoves(email, { confirm });
  console.log(`Guardar (conta → caixinha): ${result.deposits} · ${money(result.depositsTotal)}`);
  console.log(
    `Resgatar (caixinha → conta): ${result.withdrawals} · ${money(result.withdrawalsTotal)}`
  );
  if (result.balanceBefore !== null && result.balanceAfter !== null) {
    console.log(
      `Saldo da conta: ${money(result.balanceBefore)} antes, ${money(result.balanceAfter)} depois`
    );
  } else {
    console.log('Conta sem saldo inicial: o saldo não foi conferido.');
  }
  console.log(
    confirm
      ? 'Transações convertidas em transferências.'
      : 'Nada foi alterado. Rode com --confirm para converter de fato.'
  );
}

// Importar o módulo (testes) não pode executar o script.
if (require.main === module) {
  main()
    .catch((error) => {
      console.error(error instanceof Error ? error.message : error);
      process.exitCode = 1;
    })
    .finally(() => disconnectDB());
}
