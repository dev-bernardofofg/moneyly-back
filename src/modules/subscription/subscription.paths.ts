/**
 * Registro OpenAPI do módulo subscription (importado por core/openapi/generate).
 * Paths e tags seguem os dos módulos vizinhos para o contrato público não mudar.
 */
import { z } from '@core/openapi/registry';
import { wrapSuccess } from '@core/openapi/envelopes';
import {
  RecurringSuggestionSchema,
  RecurringTransactionSchema,
  SubscriptionCandidateSchema,
} from '@core/openapi/schemas';
import { created, ok, route } from '@core/openapi/route';
import { fromSubscriptionSchema, fromSuggestionsSchema } from '@modules/recurring-transaction';

route({
  method: 'get',
  path: '/transactions/subscriptions',
  tag: 'Transactions',
  summary: 'Detectar assinaturas (heurística)',
  ok: ok(wrapSuccess(z.array(SubscriptionCandidateSchema))),
});
route({
  method: 'post',
  path: '/recurring-transactions/from-subscription',
  tag: 'RecurringTransactions',
  summary: 'Converter assinatura detectada em recorrente (F10)',
  errors: [409],
  body: fromSubscriptionSchema,
  ok: created(wrapSuccess(RecurringTransactionSchema)),
});
route({
  method: 'get',
  path: '/recurring-transactions/suggestions',
  tag: 'RecurringTransactions',
  summary: 'Sugerir recorrentes a partir dos lançamentos',
  ok: ok(wrapSuccess(z.array(RecurringSuggestionSchema))),
});
route({
  method: 'post',
  path: '/recurring-transactions/from-suggestions',
  tag: 'RecurringTransactions',
  summary: 'Criar recorrentes em lote a partir das sugestões',
  errors: [404, 409],
  body: fromSuggestionsSchema,
  ok: created(wrapSuccess(z.array(RecurringTransactionSchema))),
});
