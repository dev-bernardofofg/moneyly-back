import { BadRequestError } from '@core/errors';
import type { DbExecutor } from '@modules/financial-period';
import type { Account } from '@infra/db/schema.types';
import { validateActiveAccount } from '@modules/account';
import { transferRepository } from '@modules/transfer';
import { transactionRepository } from '../repositories/transaction.repository';
import { LINK_NOT_IN_ACCOUNT_MESSAGE, TRANSFER_MATCH_WINDOW_MS } from '../transaction.constants';
import { savingsDirectionOf } from '../helpers/savings-move';
import type {
  IStatementLinkRow,
  StatementRow,
  StatementSavingsRow,
  StatementTransferRow,
  TransferMatch,
} from '../transaction.types';

/**
 * Linhas do extrato de uma conta corrente que têm a outra ponta já lançada noutra conta corrente:
 * tipo oposto, mesmo valor, até um dia de diferença. Cada transação casa com uma linha só.
 */
export const findTransferMatches = async (
  userId: string,
  account: Account | null,
  rows: StatementRow[]
): Promise<Map<string, TransferMatch>> => {
  const matches = new Map<string, TransferMatch>();
  if (!account || account.type !== 'checking' || rows.length === 0) return matches;

  const times = rows.map((row) => row.date.getTime());
  const candidates = await transactionRepository.findTransferCandidates(
    userId,
    account.id,
    new Date(Math.min(...times) - TRANSFER_MATCH_WINDOW_MS),
    new Date(Math.max(...times) + TRANSFER_MATCH_WINDOW_MS)
  );
  const used = new Set<string>();

  for (const row of rows) {
    const candidate = candidates.find(
      (transaction) =>
        !used.has(transaction.id) &&
        transaction.type !== row.type &&
        transaction.amount === row.amount &&
        Math.abs(transaction.date.getTime() - row.date.getTime()) <= TRANSFER_MATCH_WINDOW_MS
    );
    if (!candidate) continue;
    used.add(candidate.id);
    matches.set(row.externalId, { transactionId: candidate.id, accountId: candidate.accountId });
  }
  return matches;
};

/**
 * Confere, sem gravar, que a outra ponta ainda é uma transação de outra conta corrente com o mesmo
 * valor e tipo oposto. Quem confirma roda isto para todas as linhas antes de abrir a transação.
 */
export const assertTransferTarget = async (
  userId: string,
  account: Account,
  row: StatementTransferRow,
  executor?: DbExecutor
) => {
  const other = await transactionRepository.findTransferCandidateById(
    row.transferOf,
    userId,
    executor
  );
  const isPair =
    other &&
    other.accountType === 'checking' &&
    other.accountId !== account.id &&
    other.type !== row.type &&
    other.amount === row.amount;
  if (account.type !== 'checking' || !isPair) {
    throw new BadRequestError('A transação indicada não é a outra ponta desta transferência');
  }
  return other;
};

/**
 * Junta a linha importada e a transação da outra conta numa transferência: a transação some
 * (deixa de contar como receita/despesa) e os dois external ids ficam na transferência.
 */
export const convertToTransfer = async (
  userId: string,
  account: Account,
  row: StatementTransferRow,
  executor?: DbExecutor
) => {
  // Relida pelo executor: duas linhas para a mesma outra ponta não passam pelas duas.
  const other = await assertTransferTarget(userId, account, row, executor);

  const incoming = row.type === 'income';
  const transfer = await transferRepository.create(
    {
      userId,
      fromAccountId: incoming ? other.accountId : account.id,
      toAccountId: incoming ? account.id : other.accountId,
      amount: row.amount,
      // A data da saída é quando o dinheiro deixou de estar disponível.
      date: incoming ? other.date : row.date,
      description: null,
      fromExternalId: incoming ? other.externalId : row.externalId,
      toExternalId: incoming ? row.externalId : other.externalId,
    },
    executor
  );
  await transactionRepository.delete(other.id, userId, executor);
  return transfer;
};

/**
 * Confere, sem gravar, que a linha é a ponta desta conta numa transferência já lançada no app.
 */
export const assertTransferLink = async (
  userId: string,
  account: Account,
  row: IStatementLinkRow
) => {
  const transfer = await transferRepository.findByIdAndUserId(row.duplicateOf, userId);
  let sideAccountId = transfer?.toAccountId;
  if (row.type === 'expense') sideAccountId = transfer?.fromAccountId;
  if (sideAccountId !== account.id || transfer?.amount !== row.amount) {
    throw new BadRequestError(LINK_NOT_IN_ACCOUNT_MESSAGE);
  }
};

/**
 * Confere, sem gravar, que a linha é um movimento de caixinha e a caixinha está ativa.
 */
export const assertSavingsMove = async (
  userId: string,
  account: Account,
  row: StatementSavingsRow
) => {
  const savings = await validateActiveAccount(row.savingsAccountId, userId);
  const direction = savingsDirectionOf(row.title, row.type);
  if (account.type !== 'checking' || savings.type !== 'savings' || direction === null) {
    throw new BadRequestError('A linha não é um movimento de caixinha');
  }
  return { savings, direction };
};

/**
 * Dinheiro guardado ou resgatado: a caixinha não tem extrato, então só a ponta da conta
 * corrente leva o id do arquivo. Reimportar o arquivo reconhece a linha por esse id.
 */
export const moveToSavings = async (
  userId: string,
  account: Account,
  row: StatementSavingsRow,
  executor?: DbExecutor
) => {
  const { savings, direction } = await assertSavingsMove(userId, account, row);

  const deposit = direction === 'deposit';
  return transferRepository.create(
    {
      userId,
      fromAccountId: deposit ? account.id : savings.id,
      toAccountId: deposit ? savings.id : account.id,
      amount: row.amount,
      date: row.date,
      description: null,
      fromExternalId: deposit ? row.externalId : null,
      toExternalId: deposit ? null : row.externalId,
    },
    executor
  );
};
