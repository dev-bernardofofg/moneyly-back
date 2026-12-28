import { parseTransactionDate } from '@core/helpers/dates';
import { ResponseHandler } from '@core/helpers/response-handler';
import type { PaginationParams } from '@core/helpers/pagination.types';
import { buildTransactionsCsv } from './helpers/transaction-csv';
import { toTransactionListItem } from './helpers/transaction-list-item';
import { buildTransactionDateRange, buildTransactionFilters } from './helpers/transaction-filters';
import type { TransactionFiltersQuery, UpdateTransactionData } from './transaction.types';
import { asyncHandler } from '@core/middlewares/async-handler';
import type { AuthRequest } from '@modules/auth';
import { BadRequestError } from '@core/errors';
import { createTransactionUseCase } from './use-cases/create-transaction.use-case';
import { deleteTransactionUseCase } from './use-cases/delete-transaction.use-case';
import { getCurrentPeriodSummaryUseCase } from './use-cases/get-current-period-summary.use-case';
import { getMonthlySummaryUseCase } from './use-cases/get-monthly-summary.use-case';
import { getTransactionListUseCase } from './use-cases/get-transaction-list.use-case';
import { getTransactionSummaryUseCase } from './use-cases/get-transaction-summary.use-case';
import { listTransactionsPaginatedUseCase } from './use-cases/list-transactions-paginated.use-case';
import { updateTransactionUseCase } from './use-cases/update-transaction.use-case';
import { validatePagination } from '@core/validations/pagination.validation';
import { confirmTransactionImportUseCase } from './use-cases/confirm-transaction-import.use-case';
import { previewTransactionImportUseCase } from './use-cases/preview-transaction-import.use-case';

export const createTransaction = asyncHandler<AuthRequest>(async (req, res) => {
  const { type, title, amount, category, description, date, accountId, idempotencyKey, tags } =
    req.body;

  const newTransaction = await createTransactionUseCase(req.user.id, {
    type,
    title,
    amount,
    category,
    description,
    date,
    accountId,
    idempotencyKey,
    tags,
  });
  return ResponseHandler.created(res, newTransaction, 'Transação criada com sucesso');
});

export const getTransactions = asyncHandler<AuthRequest>(async (req, res) => {
  const { page, limit } = req.query as PaginationParams;
  const filters = buildTransactionFilters(req.query);
  // Só a lista ordena: a exportação não valida a query e mantém a ordem por data
  const { sort } = req.query as TransactionFiltersQuery;
  if (sort) filters.sort = sort;

  const pagination = await validatePagination(page, limit);

  const [paginatedResult, summary] = await Promise.all([
    pagination ? listTransactionsPaginatedUseCase(req.user.id, pagination, filters) : null,
    getTransactionListUseCase(req.user.id, filters),
  ]);

  const transactionSummary = {
    totalExpense: summary.totalExpense,
    totalIncome: summary.totalIncome,
    percentUsed: summary.percentUsed,
    alert: summary.alert,
    cardUnposted: summary.cardUnposted,
  };

  if (pagination && paginatedResult) {
    return ResponseHandler.paginated(
      res,
      paginatedResult.data.map(toTransactionListItem),
      paginatedResult.pagination,
      'Transações recuperadas com sucesso',
      { summary: transactionSummary }
    );
  }

  return ResponseHandler.success(
    res,
    {
      data: summary.transactions.map(toTransactionListItem),
      pagination: {
        page: 1,
        limit: summary.transactions.length,
        total: summary.transactions.length,
        totalPages: 1,
        hasNext: false,
        hasPrev: false,
      },
      summary: transactionSummary,
    },
    'Transações recuperadas com sucesso'
  );
});

export const updateTransaction = asyncHandler<AuthRequest>(async (req, res) => {
  const { id } = req.params;
  if (!id) throw new BadRequestError('ID da transação não fornecido');

  const {
    type,
    title,
    amount,
    category,
    description,
    date,
    accountId,
    recurringTransactionId,
    tags,
  } = req.body;

  const updateData: UpdateTransactionData = {};
  // 'yyyy-MM-dd' em new Date vira meia-noite UTC = dia anterior em SP
  if (date) updateData.date = parseTransactionDate(date);
  if (type) updateData.type = type;
  if (title) updateData.title = title;
  if (amount) updateData.amount = amount;
  if (category) updateData.categoryId = category;
  if (accountId) updateData.accountId = accountId;
  // string vazia é intenção de limpar a descrição — só `undefined` significa "não mexer"
  if (description !== undefined) updateData.description = description || null;
  if (recurringTransactionId !== undefined) {
    updateData.recurringTransactionId = recurringTransactionId;
  }

  if (tags) updateData.tags = tags;

  const transaction = await updateTransactionUseCase(id, req.user.id, updateData);
  return ResponseHandler.success(res, transaction, 'Transação atualizada com sucesso');
});

export const deleteTransaction = asyncHandler<AuthRequest>(async (req, res) => {
  const { id } = req.params;
  if (!id) throw new BadRequestError('ID da transação não fornecido');

  await deleteTransactionUseCase(id, req.user.id);
  return ResponseHandler.success(res, null, 'Transação deletada com sucesso');
});

export const getTransactionSummary = asyncHandler<AuthRequest>(async (req, res) => {
  const summary = await getTransactionSummaryUseCase(req.user.id);
  return ResponseHandler.success(res, summary, 'Resumo das transações gerado com sucesso');
});

export const getMonthlySummary = asyncHandler<AuthRequest>(async (req, res) => {
  const filters = buildTransactionDateRange(req.query);

  const summaryArray = await getMonthlySummaryUseCase(req.user.id, filters);
  return ResponseHandler.success(res, summaryArray, 'Resumo mensal gerado com sucesso');
});

export const exportTransactionsCsv = asyncHandler<AuthRequest>(async (req, res) => {
  const filters = buildTransactionFilters(req.query);

  const { transactions, unposted } = await getTransactionListUseCase(req.user.id, filters);

  return ResponseHandler.csv(res, 'transacoes', buildTransactionsCsv(transactions, unposted));
});

export const getCurrentFinancialPeriodSummary = asyncHandler<AuthRequest>(async (req, res) => {
  const summary = await getCurrentPeriodSummaryUseCase(req.user.id);
  return ResponseHandler.success(
    res,
    summary,
    'Resumo do período financeiro atual gerado com sucesso'
  );
});

export const previewTransactionImport = asyncHandler<AuthRequest>(async (req, res) => {
  const preview = await previewTransactionImportUseCase(
    req.user.id,
    req.body.file,
    req.body.accountId
  );
  return ResponseHandler.success(res, preview, 'Prévia do extrato gerada com sucesso');
});

export const confirmTransactionImport = asyncHandler<AuthRequest>(async (req, res) => {
  const result = await confirmTransactionImportUseCase(req.user.id, req.body);
  return ResponseHandler.created(res, result, 'Extrato importado com sucesso');
});
