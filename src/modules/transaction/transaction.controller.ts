import { formatCents } from '@core/helpers/amount';
import { buildCsv, neutralizeFormula } from '@core/helpers/csv';
import {
  formatBrazilianDate,
  formatIsoDateSaoPaulo,
  parseTransactionDate,
} from '@core/helpers/dates';
import { ResponseHandler } from '@core/helpers/response-handler';
import type { PaginationParams } from '@core/helpers/pagination.types';
import { buildTransactionFilters } from './helpers/transaction-filters';
import { CARD_UNPOSTED_TITLE } from './transaction.constants';
import type { TransactionFilters, UpdateTransactionData } from './transaction.types';
import { asyncHandler } from '@core/middlewares/async-handler';
import type { AuthRequest } from '@modules/auth/auth.types';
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
import {
  confirmTransactionImportUseCase,
  previewTransactionImportUseCase,
} from './use-cases/import-transactions.use-case';

export const createTransaction = asyncHandler<AuthRequest>(async (req, res) => {
  const { type, title, amount, category, description, date, accountId } = req.body;

  const newTransaction = await createTransactionUseCase(req.user.id, {
    type,
    title,
    amount,
    category,
    description,
    date,
    accountId,
  });
  return ResponseHandler.created(res, newTransaction, 'Transação criada com sucesso');
});

export const getTransactions = asyncHandler<AuthRequest>(async (req, res) => {
  const { page, limit } = req.query as PaginationParams;
  const filters = buildTransactionFilters(req.query);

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
      paginatedResult.data,
      paginatedResult.pagination,
      'Transações recuperadas com sucesso',
      { summary: transactionSummary }
    );
  }

  return ResponseHandler.success(
    res,
    {
      data: summary.transactions,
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

  const { type, title, amount, category, description, date, accountId, recurringTransactionId } =
    req.body;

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
  const { startDate, endDate } = req.query;

  const filters: Pick<TransactionFilters, 'startDate' | 'endDate'> = {};
  if (startDate) filters.startDate = new Date(startDate as string);
  if (endDate) filters.endDate = new Date(endDate as string);

  const summaryArray = await getMonthlySummaryUseCase(req.user.id, filters);
  return ResponseHandler.success(res, summaryArray, 'Resumo mensal gerado com sucesso');
});

export const exportTransactionsCsv = asyncHandler<AuthRequest>(async (req, res) => {
  const filters = buildTransactionFilters(req.query);

  const { transactions, unposted } = await getTransactionListUseCase(req.user.id, filters);

  const headers = ['ID', 'Tipo', 'Título', 'Valor', 'Categoria', 'Descrição', 'Data'];
  const rows = transactions.map((tx) => [
    tx.id,
    tx.type === 'income' ? 'Receita' : 'Despesa',
    neutralizeFormula(tx.title),
    formatCents(tx.amount),
    neutralizeFormula(tx.category.name),
    tx.description === null ? '' : neutralizeFormula(tx.description),
    formatBrazilianDate(tx.date),
  ]);
  for (const row of unposted) {
    rows.push([
      '',
      'Despesa',
      CARD_UNPOSTED_TITLE,
      formatCents(row.amount),
      neutralizeFormula(row.category.name),
      '',
      '',
    ]);
  }

  const csv = buildCsv([headers, ...rows]);

  const filename = `transacoes-${formatIsoDateSaoPaulo(new Date())}.csv`;
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send('﻿' + csv);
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
