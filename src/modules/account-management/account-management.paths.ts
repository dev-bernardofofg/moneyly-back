/**
 * Registro OpenAPI do módulo account-management (importado por core/openapi/generate).
 */
import { z } from '@core/openapi/registry';
import { wrapSuccess } from '@core/openapi/envelopes';
import { AccountSchema, CardBillPaymentSchema, CardOpenBillSchema } from '@core/openapi/schemas';
import { created, nullData, ok, route } from '@core/openapi/route';
import { idParamSchema } from '@core/schemas/id-param.schema';
import {
  billPaymentParamsSchema,
  createAccountSchema,
  markBillPaidSchema,
  openBillSchema,
  updateAccountSchema,
} from './schemas/account.schema';

route({
  method: 'get',
  path: '/accounts/',
  tag: 'Accounts',
  summary: 'Listar contas e cartões ativos (cria a conta padrão se faltar)',
  ok: ok(wrapSuccess(z.array(AccountSchema))),
});
route({
  method: 'post',
  path: '/accounts/',
  tag: 'Accounts',
  summary: 'Criar conta ou cartão',
  errors: [409],
  body: createAccountSchema,
  ok: created(wrapSuccess(AccountSchema)),
});
route({
  method: 'put',
  path: '/accounts/{id}',
  tag: 'Accounts',
  summary: 'Atualizar conta ou cartão',
  errors: [409],
  params: idParamSchema,
  body: updateAccountSchema,
  ok: ok(wrapSuccess(AccountSchema)),
});
route({
  method: 'delete',
  path: '/accounts/{id}',
  tag: 'Accounts',
  summary: 'Remover conta ou cartão (soft delete; a padrão não pode)',
  params: idParamSchema,
  ok: ok(nullData),
});
route({
  method: 'put',
  path: '/accounts/{id}/open-bill',
  tag: 'Accounts',
  summary: 'Informar quanto falta pagar da fatura aberta do cartão',
  params: idParamSchema,
  body: openBillSchema,
  ok: ok(wrapSuccess(CardOpenBillSchema)),
});
route({
  method: 'post',
  path: '/accounts/{id}/bill-payment',
  tag: 'Accounts',
  summary: 'Marcar como paga a fatura do cartão que vence na data',
  params: idParamSchema,
  body: markBillPaidSchema,
  ok: ok(wrapSuccess(CardBillPaymentSchema)),
});
route({
  method: 'delete',
  path: '/accounts/{id}/bill-payment/{dueDate}',
  tag: 'Accounts',
  summary: 'Voltar a fatura do cartão para pendente',
  params: billPaymentParamsSchema,
  ok: ok(nullData),
});
