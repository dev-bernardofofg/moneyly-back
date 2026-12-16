import { formatBrazilianDate } from '@core/helpers/dates';
import { ResponseHandler } from '@core/helpers/response-handler';
import { asyncHandler } from '@core/middlewares/async-handler';
import type { AuthRequest } from '@modules/auth/auth.types';
import {
  DEFAULT_FINANCIAL_DAY_END,
  DEFAULT_FINANCIAL_DAY_START,
} from '@modules/user/user.constants';
import type {
  CardBillHistoryQuery,
  DashboardOverviewRequest,
  PeriodIdQuery,
} from './overview.types';
import { getAvailablePeriodsUseCase } from './use-cases/get-available-periods.use-case';
import { getCardBillHistoryUseCase } from './use-cases/get-card-bill-history.use-case';
import { getCardBillsUseCase } from './use-cases/get-card-bills.use-case';
import { getDashboardOverviewUseCase } from './use-cases/get-dashboard-overview.use-case';
import { getDashboardPreviewsUseCase } from './use-cases/get-dashboard-previews.use-case';
import { getFinancialInsightsUseCase } from './use-cases/get-financial-insights.use-case';
import { getFreeBalanceUseCase } from './use-cases/get-free-balance.use-case';
import { getPeriodTransactionsUseCase } from './use-cases/get-period-transactions.use-case';

export const getDashboardOverview = asyncHandler<DashboardOverviewRequest>(async (req, res) => {
  const { user } = req;
  const { periodId } = req.query;
  const { id: userId, financialDayStart, financialDayEnd } = user;

  let startDay = DEFAULT_FINANCIAL_DAY_START;
  if (financialDayStart != null) startDay = financialDayStart;
  let endDay = DEFAULT_FINANCIAL_DAY_END;
  if (financialDayEnd != null) endDay = financialDayEnd;

  const { transactions, availablePeriods, selectedPeriod } = await getPeriodTransactionsUseCase(
    userId,
    { startDay, endDay },
    periodId
  );

  const { stats, chart, recentTransactions } = await getDashboardOverviewUseCase(
    userId,
    transactions,
    selectedPeriod
  );

  const previews = await getDashboardPreviewsUseCase(userId, startDay, endDay);

  return ResponseHandler.success(
    res,
    {
      stats,
      previews,
      selectedPeriod: selectedPeriod
        ? {
            id: selectedPeriod.id,
            startDate: selectedPeriod.startDate,
            endDate: selectedPeriod.endDate,
            label: selectedPeriod.label,
            transactionCount: selectedPeriod.transactionCount,
            description: `Período financeiro: ${formatBrazilianDate(
              selectedPeriod.startDate
            )} a ${formatBrazilianDate(selectedPeriod.endDate)}`,
          }
        : null,
      availablePeriods,
      chart,
      recentTransactions,
      transactionsCount: transactions.length,
    },
    'Dados do dashboard recuperados com sucesso'
  );
});

export const getAvailablePeriods = asyncHandler<AuthRequest>(async (req, res) => {
  const availablePeriods = await getAvailablePeriodsUseCase(req.user.id);
  return ResponseHandler.success(
    res,
    availablePeriods,
    'Períodos financeiros disponíveis recuperados com sucesso'
  );
});

export const getFinancialInsights = asyncHandler<AuthRequest>(async (req, res) => {
  const { periodId } = req.query as PeriodIdQuery;
  const insights = await getFinancialInsightsUseCase(req.user.id, periodId);
  return ResponseHandler.success(res, insights, 'Insights financeiros gerados com sucesso');
});

export const getForecast = asyncHandler<AuthRequest>(async (req, res) => {
  const freeBalance = await getFreeBalanceUseCase(req.user.id);
  return ResponseHandler.success(res, { freeBalance }, 'Saldo Livre calculado com sucesso');
});

export const getCardBills = asyncHandler<AuthRequest>(async (req, res) => {
  const { periodId } = req.query as PeriodIdQuery;
  const bills = await getCardBillsUseCase(req.user.id, periodId);
  return ResponseHandler.success(res, bills, 'Faturas do período recuperadas com sucesso');
});

export const getCardBillHistory = asyncHandler<AuthRequest>(async (req, res) => {
  const { accountId } = req.query as unknown as CardBillHistoryQuery;
  const history = await getCardBillHistoryUseCase(req.user.id, accountId);
  return ResponseHandler.success(res, history, 'Histórico de faturas recuperado com sucesso');
});
