import { formatBrazilianDate } from '@core/helpers/dates';
import { ResponseHandler } from '@core/helpers/response-handler';
import { asyncHandler } from '@core/middlewares/async-handler';
import type { AuthRequest } from '@modules/auth';
import { lastDayOf } from '@modules/financial-period';
import type {
  CardBillHistoryQuery,
  DashboardOverviewRequest,
  IInsightPlacesQuery,
  PeriodIdQuery,
} from './overview.types';
import { getAvailablePeriodsUseCase } from './use-cases/get-available-periods.use-case';
import { getCardBillHistoryUseCase } from './use-cases/get-card-bill-history.use-case';
import { getCardBillsUseCase } from './use-cases/get-card-bills.use-case';
import { getDashboardOverviewUseCase } from './use-cases/get-dashboard-overview.use-case';
import { getDashboardPreviewsUseCase } from './use-cases/get-dashboard-previews.use-case';
import { getFinancialInsightsUseCase } from './use-cases/get-financial-insights.use-case';
import { getFreeBalanceUseCase } from './use-cases/get-free-balance.use-case';
import { getInsightPlacesUseCase } from './use-cases/get-insight-places.use-case';
import { getMoneyFlowUseCase } from './use-cases/get-money-flow.use-case';
import { getPeriodTransactionsUseCase } from './use-cases/get-period-transactions.use-case';

export const getDashboardOverview = asyncHandler<DashboardOverviewRequest>(async (req, res) => {
  const { periodId } = req.query;
  const userId = req.user.id;

  const { transactions, availablePeriods, selectedPeriod } = await getPeriodTransactionsUseCase(
    userId,
    periodId
  );

  const { stats, chart, recentTransactions } = await getDashboardOverviewUseCase(
    userId,
    transactions,
    selectedPeriod
  );

  const previews = await getDashboardPreviewsUseCase(userId);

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
            )} a ${formatBrazilianDate(lastDayOf(selectedPeriod.endDate))}`,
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

export const getInsightPlaces = asyncHandler<AuthRequest>(async (req, res) => {
  const { periodId, categoryId } = req.query as unknown as IInsightPlacesQuery;
  const places = await getInsightPlacesUseCase(req.user.id, periodId, categoryId);
  return ResponseHandler.success(res, places, 'Lugares da categoria recuperados com sucesso');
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

export const getMoneyFlow = asyncHandler<AuthRequest>(async (req, res) => {
  const { periodId } = req.query as PeriodIdQuery;
  const flow = await getMoneyFlowUseCase(req.user.id, periodId);
  return ResponseHandler.success(res, flow, 'Caminho do dinheiro recuperado com sucesso');
});
