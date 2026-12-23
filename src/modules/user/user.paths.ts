/**
 * Registro OpenAPI do módulo user (importado por core/openapi/generate).
 */
import { z } from '@core/openapi/registry';
import { wrapSuccess } from '@core/openapi/envelopes';
import {
  FinancialPeriodCloseSchema,
  FinancialPeriodListItemSchema,
  FinancialPeriodSchema,
  FinancialPeriodStateSchema,
  FinancialPeriodUpdateSchema,
  IncomeAndPeriodUpdateSchema,
  UserSchema,
} from '@core/openapi/schemas';
import { ok, route } from '@core/openapi/route';
import {
  adjustExpectedEndSchema,
  closeFinancialPeriodSchema,
  periodIdParamSchema,
  startFinancialPeriodSchema,
  updateFinancialPeriodSchema,
  updateIncomeAndPeriodSchema,
} from './schemas/user.schema';

route({
  method: 'get',
  path: '/user/me',
  tag: 'User',
  summary: 'Perfil do usuário autenticado',
  ok: ok(wrapSuccess(UserSchema)),
});
route({
  method: 'put',
  path: '/user/financial-period',
  tag: 'User',
  summary: 'Atualizar período financeiro',
  body: updateFinancialPeriodSchema,
  ok: ok(wrapSuccess(FinancialPeriodUpdateSchema)),
});
route({
  method: 'put',
  path: '/user/income-and-period',
  tag: 'User',
  summary: 'Configuração inicial: período financeiro (encerra o firstAccess)',
  body: updateIncomeAndPeriodSchema,
  ok: ok(wrapSuccess(IncomeAndPeriodUpdateSchema)),
});
route({
  method: 'get',
  path: '/user/financial-periods',
  tag: 'User',
  summary: 'Listar períodos financeiros',
  ok: ok(wrapSuccess(z.array(FinancialPeriodListItemSchema))),
});
route({
  method: 'post',
  path: '/user/financial-periods/start',
  tag: 'User',
  summary:
    'Primeiro acesso: definir o início do período atual e a data prevista (exclusiva); 409 depois dele',
  errors: [409],
  body: startFinancialPeriodSchema,
  ok: ok(wrapSuccess(FinancialPeriodStateSchema)),
});
route({
  method: 'post',
  path: '/user/financial-periods/close',
  errors: [409],
  tag: 'User',
  summary:
    'Fechar o período aberto no último dia e abrir o seguinte com a data prevista (exclusiva)',
  body: closeFinancialPeriodSchema,
  ok: ok(wrapSuccess(FinancialPeriodCloseSchema)),
});
route({
  method: 'patch',
  path: '/user/financial-periods/open',
  errors: [409],
  tag: 'User',
  summary: 'Ajustar a data prevista (exclusiva) do período aberto',
  body: adjustExpectedEndSchema,
  ok: ok(wrapSuccess(FinancialPeriodStateSchema)),
});
route({
  method: 'post',
  path: '/user/financial-periods/reopen',
  errors: [409],
  tag: 'User',
  summary: 'Desfazer o último fechamento',
  ok: ok(wrapSuccess(FinancialPeriodStateSchema)),
});
route({
  method: 'get',
  path: '/user/financial-periods/{periodId}',
  tag: 'User',
  summary: 'Buscar período por ID',
  params: periodIdParamSchema,
  ok: ok(wrapSuccess(FinancialPeriodSchema)),
});
