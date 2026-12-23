import { isWithinYearsOfToday, spDayString, spEndOfDay, spMidnight } from '@core/helpers/dates';
import {
  BUSINESS_DATE_MAX_FUTURE_YEARS,
  BUSINESS_DATE_MAX_PAST_YEARS,
  BUSINESS_DATE_WINDOW_MESSAGE,
} from '@core/helpers/dates.constants';
import { accountRepository } from '@modules/account/repositories/account.repository';
import { billPaymentOutflowRepository } from '@modules/account/repositories/bill-payment-outflow.repository';
import { cardOpenBillRepository } from '@modules/account/repositories/card-open-bill.repository';
import { isBill, isWeakStatementKey, requiredAccountType } from '../helpers/statement-key';
import { assertAccountType, findStatementAccount } from '../helpers/statement-account';
import { BadRequestError } from '@core/errors';
import type { Account, NewTransaction } from '@infra/db/schema.types';
import { logger } from '@core/lib/logger';
import { categoryRepository } from '@modules/category/repositories/category.repository';
import {
  billDueDateFor,
  closingDateOf,
  nearestDueDate,
  statementDueOf,
} from '@modules/account/helpers/billing-date';
import { withResolvedAccount } from '@modules/account/use-cases/account.use-cases';
import { financialPeriodService } from '@modules/financial-period';
import { transferRepository } from '@modules/transfer/repositories/transfer.repository';
import { registerImportedBillPayments } from './import-bill-payments.use-case';
import { salaryOfPendingRows } from './salary-of-rows.use-case';
import {
  assertSavingsMove,
  assertTransferTarget,
  convertToTransfer,
  findTransferMatches,
  moveToSavings,
} from './import-transfers.use-case';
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
import { periodDateFor } from '../helpers/period-date';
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
  SALARY_CHECKING_ONLY_MESSAGE,
  TITLE_HISTORY_LIMIT,
} from '../transaction.constants';
import type {
  BillStatement,
  ConfirmImportInput,
  ImportItemStatus,
  OfxStatement,
  OfxTransaction,
  SalaryOf,
  SalaryRecurrenceDay,
  TransferMatch,
} from '../transaction.types';
import {
  validateCategoryExistsForUser,
  validateIncomeRecurrence,
} from '../validations/transaction.validation';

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
  // Fatura no cartão: o que já está nela é candidato, venha de onde vier a data.
  let scope: ReconcileScope;
  if (statementDue) {
    scope = { billDueDate: statementDue };
  } else {
    scope = {
      start: new Date(Math.min(...times) - RECONCILE_MARGIN_MS),
      end: spEndOfDay(new Date(Math.max(...times) + RECONCILE_MARGIN_MS)),
    };
  }
  const [owners, importedAsTransfer, importedAsOutflow, candidates, history, categories] =
    await Promise.all([
      transactionRepository.findImportedOwners(userId, externalIds),
      transferRepository.findExternalIds(userId, externalIds),
      billPaymentOutflowRepository.findExternalIds(userId, externalIds),
      transactionRepository.findReconcileCandidates(userId, account.id, scope),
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
  const pendingRows = statement.transactions.filter(
    (transaction) => !importedIds.has(transaction.externalId) && !isBillMovement(transaction)
  );
  // No mesmo formato quem reconhece a linha é o externalId: valor e data iguais são outra linha.
  const matches = reconcile(pendingRows, candidates, {
    samePeriod: 'billDueDate' in scope,
    canMatch: (_row, { externalId }) =>
      externalId === null || isPdfExternalId(externalId) !== fromPdf,
  });
  const transferMatches = await findTransferMatches(
    userId,
    account,
    pendingRows.filter(
      (transaction) => !matches.has(transaction.externalId) && !isSavingsMove(transaction)
    )
  );
  const suggester = buildImportCategorySuggester(history, categories);

  const statusOf = (transaction: OfxTransaction): ImportItemStatus => {
    const match = matches.get(transaction.externalId);
    if (importedIds.has(transaction.externalId) || match?.kind === 'imported') return 'imported';
    if (isBillMovement(transaction)) return 'bill_payment';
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

export const confirmTransactionImportUseCase = async (userId: string, input: ConfirmImportInput) =>
  withResolvedAccount(userId, input.accountId, (account) =>
    confirmImportOnAccount(userId, input, account)
  );

const confirmImportOnAccount = async (
  userId: string,
  { items, billPayments, billDueDate, accountKey, from, through }: ConfirmImportInput,
  account: Account
) => {
  assertAccountType(account, requiredAccountType(accountKey, Boolean(billDueDate)));
  const transferItems = items.filter((item) => item.transferOf);
  const linkItems = items.filter((item) => !item.transferOf && item.duplicateOf);
  const savingsItems = items.filter(
    (item) => !item.transferOf && !item.duplicateOf && item.savingsAccountId
  );
  const transactionItems = items.filter(
    (item) => !item.transferOf && !item.duplicateOf && !item.savingsAccountId
  );
  const categoryIds = [...new Set(transactionItems.map((item) => item.categoryId!))];
  for (const categoryId of categoryIds) await validateCategoryExistsForUser(categoryId, userId);

  // Entrada marcada como salário: conta no período da ocorrência que ela paga. Vale para toda
  // linha, mesmo a que vira transferência ou confirma um lançamento: vínculo inválido nunca passa.
  const salaryById = new Map<string, SalaryRecurrenceDay>();
  const linkedItems = items.filter((item) => item.recurringTransactionId);
  if (linkedItems.length > 0 && account.type !== 'checking') {
    throw new BadRequestError(SALARY_CHECKING_ONLY_MESSAGE);
  }
  if (linkedItems.some((item) => item.type !== 'income')) {
    throw new BadRequestError('Só uma entrada pode ser o salário');
  }
  for (const item of linkedItems) {
    if (salaryById.has(item.recurringTransactionId!)) continue;
    const recurrence = await validateIncomeRecurrence(item.recurringTransactionId!, userId);
    salaryById.set(item.recurringTransactionId!, recurrence);
  }

  let statementDue: Date | null = null;
  if (billDueDate) statementDue = statementDueOf(account, billDueDate);

  // Um período por dia que o decide, não por linha: extratos têm dezenas de lançamentos no
  // mesmo dia (e numa fatura todas as compras fecham no mesmo dia).
  const periodByDay = new Map<string, string>();
  const rows: Omit<NewTransaction, 'id' | 'createdAt' | 'updatedAt'>[] = [];
  for (const item of transactionItems) {
    let salary: SalaryRecurrenceDay | null = null;
    let recurringTransactionId: string | null = null;
    if (item.recurringTransactionId) {
      recurringTransactionId = item.recurringTransactionId;
      salary = salaryById.get(recurringTransactionId)!;
    }
    // Linha de fatura em PDF conta no fechamento dela: a data pode ser a da compra parcelada.
    let periodDate: Date;
    if (statementDue)
      periodDate = closingDateOf(statementDue, account.closingDay!, account.dueDay!);
    else periodDate = periodDateFor(account, item.date, salary);
    const day = spDayString(periodDate);
    let periodId = periodByDay.get(day);
    if (!periodId) {
      periodId = await financialPeriodService.findOrCreatePeriodForDate(userId, periodDate);
      periodByDay.set(day, periodId);
    }
    let itemBillDue = statementDue;
    if (!billDueDate) itemBillDue = billDueDateFor(account, item.date);
    rows.push({
      userId,
      type: item.type,
      title: item.title,
      amount: item.amount,
      categoryId: item.categoryId!,
      description: null,
      date: item.date,
      periodId,
      billDueDate: itemBillDue,
      recurringTransactionId,
      externalId: item.externalId,
      accountId: account.id,
    });
  }

  // Tudo que depende de outra linha é conferido antes de abrir a transação: erro de validação
  // não pode deixar metade do arquivo gravada.
  const transferIds = new Set<string>();
  for (const item of transferItems) {
    if (transferIds.has(item.transferOf!)) {
      throw new BadRequestError(
        'Mais de uma linha aponta para a mesma outra ponta da transferência'
      );
    }
    transferIds.add(item.transferOf!);
    await assertTransferTarget(userId, account, { ...item, transferOf: item.transferOf! });
  }
  for (const item of savingsItems) {
    await assertSavingsMove(userId, account, { ...item, savingsAccountId: item.savingsAccountId! });
  }
  for (const item of linkItems) {
    const existing = await transactionRepository.findByIdAndUserId(item.duplicateOf!, userId);
    if (!existing || existing.accountId !== account.id || existing.type !== item.type) {
      throw new BadRequestError('O lançamento indicado não pertence a esta conta');
    }
  }

  // DTEND futuro não pode marcar a conta como em dia além de hoje (nem vazar a ocorrência de
  // hoje para o passado coberto).
  const today = spMidnight(new Date());
  const capped = (date: Date) => (date > today ? today : date);
  let dueDate: Date | null = null;
  if (billDueDate != null) dueDate = billDueDate;

  // Sem notificação por linha: importar 80 lançamentos não pode virar 80 pushes.
  const { created, linked } = await transactionRepository.runInTransaction(async (tx) => {
    const inserted = await transactionRepository.createManyImported(rows, tx);

    // A fatura em PDF substitui o valor informado. O arquivo pode trazer o vencimento empurrado
    // (fim de semana), e o informado está no dia do cadastro do cartão.
    if (billDueDate && account.type === 'credit_card') {
      await cardOpenBillRepository.remove(
        {
          userId,
          accountId: account.id,
          dueDate: nearestDueDate(account.dueDay!, billDueDate),
        },
        tx
      );
    }

    // Na fatura a linha é só o crédito do pagamento: o dinheiro sai quando vem o extrato da conta.
    if (account.type === 'checking') {
      await billPaymentOutflowRepository.createMany(
        billPayments
          .filter((payment) => payment.type === 'expense')
          .map(({ externalId, amount, date }) => ({
            userId,
            accountId: account.id,
            amount,
            date,
            externalId,
          })),
        tx
      );
    }

    for (const item of transferItems) {
      await convertToTransfer(userId, account, { ...item, transferOf: item.transferOf! }, tx);
    }

    for (const item of savingsItems) {
      await moveToSavings(
        userId,
        account,
        { ...item, savingsAccountId: item.savingsAccountId! },
        tx
      );
    }

    // Já lançada no app: a linha confirma o lançamento (id do arquivo + valor real), sem duplicar.
    let linkedCount = 0;
    for (const item of linkItems) {
      const wasLinked = await transactionRepository.linkImported(
        item.duplicateOf!,
        userId,
        { externalId: item.externalId, amount: item.amount },
        tx
      );
      if (wasLinked) linkedCount++;
    }

    await accountRepository.recordImport(
      account.id,
      userId,
      {
        statementKey: isWeakStatementKey(accountKey) ? undefined : accountKey,
        from: from ? capped(from) : null,
        through: capped(through),
        dueDate,
      },
      tx
    );
    return { created: inserted, linked: linkedCount };
  });

  // Depois do commit: leem as linhas recém-gravadas. Falha aqui não desfaz a importação.
  await financialPeriodService.settleRows(
    userId,
    created.map(({ id }) => id)
  );
  let billsPaid = 0;
  try {
    billsPaid = await registerImportedBillPayments(userId, account, billPayments);
  } catch (error) {
    logger.error('[transactions] marking imported bill payments failed', error as Error);
  }

  return {
    created: created.length,
    skipped: transactionItems.length - created.length,
    billsPaid,
    transfers: transferItems.length + savingsItems.length,
    linked,
  };
};
