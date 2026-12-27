import { isWithinYearsOfToday, spEndOfDay } from '@core/helpers/dates';
import {
  BUSINESS_DATE_MAX_FUTURE_YEARS,
  BUSINESS_DATE_MAX_PAST_YEARS,
  BUSINESS_DATE_WINDOW_MESSAGE,
} from '@core/helpers/dates.constants';
import { accountRepository, billPaymentOutflowRepository, statementDueOf } from '@modules/account';
import { isBill, isWeakStatementKey, requiredAccountType } from '../helpers/statement-key';
import { findStatementAccount } from '../helpers/statement-account';
import { BadRequestError } from '@core/errors';

import { logger } from '@core/lib/logger';
import { categoryRepository } from '@modules/category';
import { transferRepository } from '@modules/transfer';
import { salaryOfPendingRows } from './salary-of-rows.use-case';
import { findTransferMatches } from './import-transfers.use-case';
import {
  buildImportCategorySuggester,
  isBillPayment,
  isCarriedBalance,
} from '../helpers/import-category-suggester';
import { billCoveredThrough } from '../helpers/bill-coverage';
import { limitImportRows } from '../helpers/import-row-limits';
import { parseInterBill } from '../helpers/inter-bill-parser';
import { parseInterStatement } from '../helpers/inter-statement-parser';
import { parseNubankBill } from '../helpers/nubank-bill-parser';
import { parseNubankStatement } from '../helpers/nubank-statement-parser';
import { decodeOfxFile, OfxParseError, parseOfx } from '../helpers/ofx-parser';
import { outflowCandidates, transferCandidates } from '../helpers/imported-moves';
import { reconcile } from '../helpers/reconcile';
import { qualifiedExternalId, scopeExternalIds } from '../helpers/statement-external-id';
import { remainingYield } from '../helpers/yield-overlap';
import { savingsDirectionOf } from '../helpers/savings-move';
import { isPdfExternalId, isYieldExternalId } from '../helpers/statement-source';
import { extractPdfText, isPdf } from '../helpers/pdf-text';
import type { ReconcileScope } from '../repositories/ITransactionRepository';
import { transactionRepository } from '../repositories/transaction.repository';
import {
  IMPORT_MAX_ITEMS,
  RECONCILE_MARGIN_MS,
  TITLE_HISTORY_LIMIT,
} from '../transaction.constants';
import type {
  BillStatement,
  ImportItemStatus,
  OfxStatement,
  OfxTransaction,
  ReconcileCandidate,
  ReconcileRow,
  SalaryOf,
  TransferMatch,
} from '../transaction.types';

const isInBusinessWindow = (date: Date) =>
  isWithinYearsOfToday(date, BUSINESS_DATE_MAX_PAST_YEARS, BUSINESS_DATE_MAX_FUTURE_YEARS);

export const previewTransactionImportUseCase = async (
  userId: string,
  fileBase64Url: string,
  accountId?: string
) => {
  const bytes = Buffer.from(fileBase64Url, 'base64url');
  const fromPdf = isPdf(bytes);
  let statement: OfxStatement | BillStatement;
  if (fromPdf) {
    let pdfStatement: OfxStatement | BillStatement | null = null;
    try {
      const pdfText = await extractPdfText(bytes);
      pdfStatement = parseInterBill(pdfText);
      if (!pdfStatement) pdfStatement = parseNubankBill(pdfText);
      if (!pdfStatement) pdfStatement = parseInterStatement(pdfText);
      if (!pdfStatement) pdfStatement = parseNubankStatement(pdfText);
    } catch (error) {
      if (error instanceof BadRequestError) throw error;
      logger.warn(`[transactions] PDF text extraction failed: ${(error as Error).message}`);
    }
    if (!pdfStatement) {
      throw new BadRequestError(
        'PDF não reconhecido. Por enquanto só faturas e extratos de Inter e Nubank.'
      );
    }
    statement = pdfStatement;
  } else {
    try {
      statement = parseOfx(decodeOfxFile(bytes));
    } catch (error) {
      if (error instanceof OfxParseError) throw new BadRequestError(error.message);
      throw new BadRequestError('Arquivo não é um extrato OFX válido');
    }
  }
  // Mesmos limites da confirmação: linha fora deles sai da prévia em vez de derrubar o lote.
  const limited = limitImportRows(statement.transactions);
  let discardedRows = limited.discarded;
  if (statement.discarded) discardedRows += statement.discarded;
  if (limited.rows.length > IMPORT_MAX_ITEMS) {
    throw new BadRequestError(
      `O arquivo tem ${limited.rows.length} lançamentos e o limite é ${IMPORT_MAX_ITEMS} por importação. Exporte um período menor.`
    );
  }
  statement = { ...statement, transactions: limited.rows };

  // Semana sem movimento gera OFX válido sem lançamentos: o DTEND ainda atualiza a cobertura.
  const { through } = statement;
  let from: Date | null = null;
  if (statement.from != null && isInBusinessWindow(statement.from)) from = statement.from;
  if (through && !isInBusinessWindow(through)) {
    throw new BadRequestError(BUSINESS_DATE_WINDOW_MESSAGE);
  }
  if (statement.transactions.length === 0 && !through) {
    throw new BadRequestError('Nenhuma transação encontrada no extrato');
  }

  // Fatura em PDF: toda linha pertence a esta fatura, até parcela de compra antiga.
  const bill = isBill(statement) ? { dueDate: statement.dueDate, total: statement.total } : null;

  const required = requiredAccountType(statement.accountKey, bill !== null);
  const account = await findStatementAccount(userId, statement.accountKey, required, accountId);
  if (!account) {
    return {
      accountId: null,
      needsAccount: true,
      accountKey: statement.accountKey,
      requiredAccountType: required,
      from,
      through,
      bill,
      discardedRows,
      items: [],
    };
  }

  // A fatura fecha completa um dia antes do fechamento, e a última compra pode ser bem antes disso.
  let coveredThrough = through;
  if (bill) {
    const billThrough = billCoveredThrough(account, bill.dueDate);
    if (billThrough) coveredThrough = billThrough;
  }

  // Sem linhas não há o que conciliar, e Math.min/max de lista vazia daria escopo de data inválido.
  if (statement.transactions.length === 0) {
    return {
      accountId: account.id,
      needsAccount: false,
      accountKey: statement.accountKey,
      requiredAccountType: required,
      from,
      through: coveredThrough,
      bill,
      discardedRows,
      items: [],
    };
  }

  // Extrato sobreposto: o rendimento cobre o período todo, então só entra o que o anterior não somou.
  const countedYields = new Set<string>();
  if (statement.from && statement.transactions.some((row) => isYieldExternalId(row.externalId))) {
    const previousYields = await transactionRepository.findImportedYields(
      userId,
      account.id,
      statement.accountKey
    );
    const { from: periodStart } = statement;
    statement = {
      ...statement,
      transactions: statement.transactions.map((row) => {
        if (!isYieldExternalId(row.externalId)) return row;
        const remaining = remainingYield(row, periodStart, previousYields);
        if (remaining <= 0) countedYields.add(row.externalId);
        else if (remaining < row.amount) return { ...row, amount: remaining };
        return row;
      }),
    };
  }

  const times = statement.transactions.map((transaction) => transaction.date.getTime());
  // Id sem a conta (fatura, OFX sem ACCTID): consulta também o id com a conta, que a linha de um
  // segundo cartão passa a usar quando o de sempre já é de outro.
  const idsLackAccount = isBill(statement) || isWeakStatementKey(statement.accountKey);
  let externalIds = statement.transactions.map((transaction) => transaction.externalId);
  if (idsLackAccount) {
    externalIds = [
      ...externalIds,
      ...externalIds.map((externalId) => qualifiedExternalId(externalId, account.id)),
    ];
  }
  let statementDue: Date | null = null;
  if (isBill(statement)) statementDue = statementDueOf(account, statement.dueDate);
  const start = new Date(Math.min(...times) - RECONCILE_MARGIN_MS);
  const end = spEndOfDay(new Date(Math.max(...times) + RECONCILE_MARGIN_MS));
  let scope: ReconcileScope = { start, end };
  // Fatura no cartão: o que já está nela é candidato, venha de onde vier a data.
  if (statementDue) scope = { billDueDate: statementDue };
  const [
    owners,
    importedAsTransfer,
    importedAsOutflow,
    candidates,
    outflows,
    transfers,
    history,
    categories,
  ] = await Promise.all([
    transactionRepository.findImportedOwners(userId, externalIds),
    transferRepository.findExternalIds(userId, externalIds),
    billPaymentOutflowRepository.findExternalIds(userId, externalIds),
    transactionRepository.findReconcileCandidates(userId, account.id, scope),
    billPaymentOutflowRepository.findReconcileCandidates(userId, account.id, { start, end }),
    transferRepository.findInRange(userId, start, end),
    transactionRepository.findRecentTitleCategories(userId, TITLE_HISTORY_LIMIT),
    categoryRepository.findByUserId(userId),
  ]);

  // Só extrato de conta corrente guarda dinheiro; com duas caixinhas não há como saber qual.
  let savingsAccountId: string | null = null;
  if (account.type === 'checking') {
    const savingsAccounts = (await accountRepository.findActiveByUserId(userId)).filter(
      (candidate) => candidate.type === 'savings'
    );
    if (savingsAccounts.length === 1) savingsAccountId = savingsAccounts[0]!.id;
  }
  const isSavingsMove = (transaction: { title: string; type: 'income' | 'expense' }) =>
    savingsAccountId !== null && savingsDirectionOf(transaction.title, transaction.type) !== null;

  // Pagamento e saldo da fatura anterior são movimento da fatura, não compra nem renda.
  const isBillMovement = ({ title, type }: Pick<OfxTransaction, 'title' | 'type'>) =>
    isBillPayment(title, type, account.type) || isCarriedBalance(title, type, account.type);

  if (idsLackAccount) {
    statement = {
      ...statement,
      transactions: scopeExternalIds(
        statement.transactions,
        account.id,
        new Map(owners.map((owner) => [owner.externalId, owner.accountId])),
        new Set([...importedAsTransfer, ...importedAsOutflow])
      ),
    };
  }

  const importedIds = new Set([
    ...owners.map((owner) => owner.externalId),
    ...importedAsTransfer,
    ...importedAsOutflow,
    ...countedYields,
  ]);
  const unknownRows = statement.transactions.filter(
    (transaction) => !importedIds.has(transaction.externalId)
  );
  const pendingRows = unknownRows.filter((transaction) => !isBillMovement(transaction));
  // No mesmo formato quem reconhece a linha é o externalId: valor e data iguais são outra linha.
  const canMatch = (_row: ReconcileRow, { externalId }: ReconcileCandidate) =>
    externalId === null || isPdfExternalId(externalId) !== fromPdf;
  const matches = reconcile(
    pendingRows,
    [...candidates, ...transferCandidates(transfers, account.id)],
    { samePeriod: 'billDueDate' in scope, canMatch }
  );
  // À parte: compra do mesmo valor do pagamento não pode passar por ele, nem o contrário.
  const paidBills = reconcile(unknownRows.filter(isBillMovement), outflowCandidates(outflows), {
    canMatch,
  });
  const transferMatches = await findTransferMatches(
    userId,
    account,
    pendingRows.filter(
      (transaction) => !matches.has(transaction.externalId) && !isSavingsMove(transaction)
    )
  );
  const suggester = buildImportCategorySuggester(history, categories);

  const transferIds = new Set(transfers.map(({ id }) => id));
  const statusOf = (transaction: OfxTransaction): ImportItemStatus => {
    const match = matches.get(transaction.externalId);
    if (importedIds.has(transaction.externalId) || match?.kind === 'imported') return 'imported';
    if (paidBills.has(transaction.externalId)) return 'imported';
    if (isBillMovement(transaction)) return 'bill_payment';
    // Antes da caixinha: guardar de novo o que já foi digitado contaria em dobro.
    if (match && transferIds.has(match.transactionId)) return 'possible_duplicate';
    if (isSavingsMove(transaction)) return 'savings';
    if (transferMatches.has(transaction.externalId)) return 'transfer';
    if (match?.kind === 'existing') return 'possible_duplicate';
    return 'new';
  };
  // Transferência pode ser registrada como entrada, então também aceita a marca de salário. Só
  // linha nova concorre à sugestão: uma transferência maior deixaria o salário de verdade sem ela.
  const salaryRows = statement.transactions
    .filter((transaction) => ['new', 'transfer'].includes(statusOf(transaction)))
    .map((transaction) => ({ ...transaction, canSuggest: statusOf(transaction) === 'new' }));
  const salaryOfRows = await salaryOfPendingRows(userId, account, salaryRows);

  return {
    accountId: account.id,
    needsAccount: false,
    accountKey: statement.accountKey,
    requiredAccountType: required,
    from,
    through: coveredThrough,
    bill,
    discardedRows,
    items: statement.transactions.map((transaction) => {
      const match = matches.get(transaction.externalId);
      const duplicateOf = match?.kind === 'existing' ? match.transactionId : null;
      let transferOf: TransferMatch | null = null;
      const transferMatch = transferMatches.get(transaction.externalId);
      if (transferMatch) transferOf = transferMatch;
      const status = statusOf(transaction);

      const suggestion = suggester.suggest(transaction.title, transaction.type);
      let salaryOf: SalaryOf | null = null;
      let salarySuggested = false;
      const salaryRow = salaryOfRows.get(transaction.externalId);
      if (salaryRow) {
        salaryOf = salaryRow.salaryOf;
        salarySuggested = salaryRow.suggested;
      }
      return {
        ...transaction,
        status,
        duplicateOf: status === 'possible_duplicate' ? duplicateOf : null,
        transferOf: status === 'transfer' ? transferOf : null,
        savingsAccountId: status === 'savings' ? savingsAccountId : null,
        suggestedCategoryId: suggestion.categoryId,
        suggestionSource: suggestion.source,
        salaryOf,
        salarySuggested,
      };
    }),
  };
};
