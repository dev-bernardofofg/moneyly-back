/**
 * Recomeço dos dados financeiros de UM usuário (destrutivo).
 *
 * Uso: pnpm db:reset-user <email> [--confirm --expect-host=<host>]
 * Sem --confirm só conta; nada é escrito. Com --confirm, --expect-host precisa ser o host da linha
 * "Banco:" (trava contra rodar no banco errado). Faça backup antes de confirmar.
 */
import { and, eq, inArray, isNotNull, ne, or, sql } from 'drizzle-orm';
import { db, disconnectDB } from '@infra/db';
import { assertExpectedHost, readExpectedHost } from './expected-host.util';
import type { CountRow, ResetCounts, ResetOptions } from './reset-user-financial-data.types';
import {
  accounts,
  billPaymentOutflows,
  budgets,
  cardBillPayments,
  cardOpenBills,
  categories,
  freeBalanceSnapshots,
  overtimeRecords,
  recurringTransactions,
  transactions,
  transfers,
  users,
} from '@infra/db/schema';

export async function resetUserFinancialData(
  email: string,
  options: ResetOptions
): Promise<ResetCounts> {
  return db.transaction(async (tx) => {
    const [user] = await tx.select({ id: users.id }).from(users).where(eq(users.email, email));
    if (!user) throw new Error(`Usuário não encontrado: ${email}`);
    const userId = user.id;

    const count = async (query: Promise<CountRow[]>) => {
      const [row] = await query;
      if (row == null) return 0;
      return row.n;
    };

    const isOwnCategory = and(eq(categories.userId, userId), eq(categories.isGlobal, false));
    const ownCategoryIds = tx.select({ id: categories.id }).from(categories).where(isOwnCategory);

    const hasAccountState = or(
      ne(accounts.openingBalance, 0),
      isNotNull(accounts.openingBalanceDate),
      isNotNull(accounts.dataThrough),
      isNotNull(accounts.lastImportThrough)
    );

    const transactionsCount = await count(
      tx
        .select({ n: sql<number>`count(*)::int` })
        .from(transactions)
        .where(eq(transactions.userId, userId))
    );
    const transfersCount = await count(
      tx
        .select({ n: sql<number>`count(*)::int` })
        .from(transfers)
        .where(eq(transfers.userId, userId))
    );
    const billPaymentsCount = await count(
      tx
        .select({ n: sql<number>`count(*)::int` })
        .from(cardBillPayments)
        .where(eq(cardBillPayments.userId, userId))
    );
    const openBillsCount = await count(
      tx
        .select({ n: sql<number>`count(*)::int` })
        .from(cardOpenBills)
        .where(eq(cardOpenBills.userId, userId))
    );
    const billPaymentOutflowsCount = await count(
      tx
        .select({ n: sql<number>`count(*)::int` })
        .from(billPaymentOutflows)
        .where(eq(billPaymentOutflows.userId, userId))
    );
    const recurringTransactionsCount = await count(
      tx
        .select({ n: sql<number>`count(*)::int` })
        .from(recurringTransactions)
        .where(eq(recurringTransactions.userId, userId))
    );
    const categoriesCount = await count(
      tx
        .select({ n: sql<number>`count(*)::int` })
        .from(categories)
        .where(isOwnCategory)
    );
    const budgetsCount = await count(
      tx
        .select({ n: sql<number>`count(*)::int` })
        .from(budgets)
        .where(and(eq(budgets.userId, userId), inArray(budgets.categoryId, ownCategoryIds)))
    );
    const overtimeLinksCount = await count(
      tx
        .select({ n: sql<number>`count(*)::int` })
        .from(overtimeRecords)
        .where(and(eq(overtimeRecords.userId, userId), isNotNull(overtimeRecords.transactionId)))
    );
    const accountsCount = await count(
      tx
        .select({ n: sql<number>`count(*)::int` })
        .from(accounts)
        .where(and(eq(accounts.userId, userId), hasAccountState))
    );
    const balanceSnapshotsCount = await count(
      tx
        .select({ n: sql<number>`count(*)::int` })
        .from(freeBalanceSnapshots)
        .where(eq(freeBalanceSnapshots.userId, userId))
    );

    const counts: ResetCounts = {
      transactions: transactionsCount,
      transfers: transfersCount,
      billPayments: billPaymentsCount,
      openBills: openBillsCount,
      billPaymentOutflows: billPaymentOutflowsCount,
      recurringTransactions: recurringTransactionsCount,
      categories: categoriesCount,
      budgets: budgetsCount,
      overtimeLinks: overtimeLinksCount,
      accounts: accountsCount,
      balanceSnapshots: balanceSnapshotsCount,
    };

    if (!options.confirm) return counts;

    // Desvincula antes de apagar: a hora extra fica, a receita dela não.
    await tx
      .update(overtimeRecords)
      .set({ transactionId: null })
      .where(and(eq(overtimeRecords.userId, userId), isNotNull(overtimeRecords.transactionId)));
    await tx.delete(transactions).where(eq(transactions.userId, userId));
    await tx.delete(transfers).where(eq(transfers.userId, userId));
    await tx.delete(cardBillPayments).where(eq(cardBillPayments.userId, userId));
    await tx.delete(cardOpenBills).where(eq(cardOpenBills.userId, userId));
    await tx.delete(billPaymentOutflows).where(eq(billPaymentOutflows.userId, userId));
    await tx.delete(freeBalanceSnapshots).where(eq(freeBalanceSnapshots.userId, userId));
    await tx.delete(recurringTransactions).where(eq(recurringTransactions.userId, userId));
    await tx
      .delete(budgets)
      .where(and(eq(budgets.userId, userId), inArray(budgets.categoryId, ownCategoryIds)));
    await tx.delete(categories).where(isOwnCategory);
    // statement_key fica: reimportar precisa reconhecer as contas.
    await tx
      .update(accounts)
      .set({
        openingBalance: 0,
        openingBalanceDate: null,
        dataThrough: null,
        lastImportFrom: null,
        lastImportThrough: null,
        lastImportDueDate: null,
      })
      .where(and(eq(accounts.userId, userId), hasAccountState));

    return counts;
  });
}

function describeTarget(): string {
  let databaseUrl = '';
  if (process.env.DATABASE_URL != null) databaseUrl = process.env.DATABASE_URL;
  const url = new URL(databaseUrl);
  return `${url.host}${url.pathname}`;
}

async function main() {
  const args = process.argv.slice(2);
  const confirm = args.includes('--confirm');
  const email = args.find((arg) => !arg.startsWith('--'));
  if (!email) throw new Error('Uso: pnpm db:reset-user <email> [--confirm --expect-host=<host>]');

  console.log(`Banco: ${describeTarget()}`);
  if (confirm) assertExpectedHost(process.env.DATABASE_URL || '', readExpectedHost(args));
  const counts = await resetUserFinancialData(email, { confirm });
  console.log(`Transações: ${counts.transactions}`);
  console.log(`Transferências: ${counts.transfers}`);
  console.log(`Pagamentos de fatura: ${counts.billPayments}`);
  console.log(`Faturas abertas informadas: ${counts.openBills}`);
  console.log(`Saídas de pagamento de fatura: ${counts.billPaymentOutflows}`);
  console.log(`Recorrentes: ${counts.recurringTransactions}`);
  console.log(`Categorias próprias: ${counts.categories}`);
  console.log(`Orçamentos dessas categorias: ${counts.budgets}`);
  console.log(`Horas extras desvinculadas: ${counts.overtimeLinks}`);
  console.log(`Contas com saldo inicial/cobertura limpos: ${counts.accounts}`);
  console.log(`Saldos livres guardados: ${counts.balanceSnapshots}`);
  console.log(
    confirm ? 'Dados removidos.' : 'Nada foi alterado. Rode com --confirm para apagar de fato.'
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
