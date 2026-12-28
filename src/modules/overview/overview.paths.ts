/**
 * Registro OpenAPI do módulo overview (importado por core/openapi/generate).
 */
import { z } from '@core/openapi/registry';
import { wrapSuccess } from '@core/openapi/envelopes';
import {
  DashboardOverviewSchema,
  FinancialPeriodSummarySchema,
  FinancialInsightsSchema,
  ForecastResponseSchema,
  InsightPlacesSchema,
  CardBillHistorySchema,
  CardBillsSchema,
  MoneyFlowSchema,
} from '@core/openapi/schemas';
import { ok, route } from '@core/openapi/route';
import {
  cardBillHistoryQuerySchema,
  getAvailablePeriodsQuerySchema,
  getDashboardOverviewQuerySchema,
  insightPlacesQuerySchema,
} from './schemas/overview.schema';

route({
  method: 'get',
  path: '/overview/periods',
  tag: 'Overview',
  summary: 'Períodos financeiros disponíveis',
  query: getAvailablePeriodsQuerySchema,
  ok: ok(wrapSuccess(z.array(FinancialPeriodSummarySchema))),
});
route({
  method: 'get',
  path: '/overview/dashboard',
  tag: 'Overview',
  summary: 'Dados do dashboard',
  query: getDashboardOverviewQuerySchema,
  ok: ok(wrapSuccess(DashboardOverviewSchema)),
});
route({
  method: 'get',
  path: '/overview/insights',
  tag: 'Overview',
  summary: 'Gastos do período por categoria e comparados aos períodos anteriores',
  query: z.object({ periodId: z.string().uuid().optional() }),
  ok: ok(wrapSuccess(FinancialInsightsSchema)),
});
route({
  method: 'get',
  path: '/overview/insights/places',
  tag: 'Overview',
  summary: 'Onde o dinheiro de uma categoria foi gasto no período: até 5 lugares',
  query: insightPlacesQuerySchema,
  errors: [404],
  ok: ok(wrapSuccess(InsightPlacesSchema)),
});
route({
  method: 'get',
  path: '/overview/forecast',
  tag: 'Overview',
  summary: 'Saldo Livre calculado para hoje, até o próximo salário',
  ok: ok(wrapSuccess(ForecastResponseSchema)),
});
route({
  method: 'get',
  path: '/overview/card-bills',
  tag: 'Overview',
  summary: 'Faturas de cartão: as abertas no período atual, as do período nos demais',
  query: z.object({ periodId: z.string().uuid().optional() }),
  ok: ok(wrapSuccess(CardBillsSchema)),
});
route({
  method: 'get',
  path: '/overview/card-bills/history',
  tag: 'Overview',
  summary: 'Histórico mensal das faturas de um cartão e suas compras parceladas',
  query: cardBillHistoryQuerySchema,
  ok: ok(wrapSuccess(CardBillHistorySchema)),
});
route({
  method: 'get',
  path: '/overview/money-flow',
  tag: 'Overview',
  summary: 'De onde veio e para onde foi o dinheiro das contas no período',
  query: z.object({ periodId: z.string().uuid().optional() }),
  ok: ok(wrapSuccess(MoneyFlowSchema)),
});
