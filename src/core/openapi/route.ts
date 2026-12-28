/**
 * Helper de registro de endpoint no OpenAPI. Extraído de paths.ts para que
 * cada módulo registre suas rotas em <modulo>/<x>.paths.ts (ver specs/06).
 */
import { registry, z } from './registry';
import { errorResponse, wrapSuccess } from './envelopes';
import { RouteOkResponse, RouteOpts, RouteRequest } from './route.types';

export const json = (schema: z.ZodTypeAny) => ({
  content: { 'application/json': { schema } },
});

export function route(o: RouteOpts) {
  const auth = o.auth !== false;
  let ok: RouteOkResponse = { status: 200, schema: wrapSuccess() };
  if (o.ok != null) ok = o.ok;

  let okContent: Record<string, unknown> = json(ok.schema);
  if (o.csv) okContent = { content: { 'text/csv': { schema: z.string() } } };

  const responses: Record<string, unknown> = {
    [ok.status]: {
      description: 'Sucesso',
      ...okContent,
    },
    400: { description: 'Requisição inválida', ...json(errorResponse) },
  };
  if (auth) {
    responses[401] = { description: 'Não autenticado', ...json(errorResponse) };
  }
  if (o.params) {
    responses[404] = {
      description: 'Recurso não encontrado',
      ...json(errorResponse),
    };
  }

  const errorDescriptions: Record<number, string> = {
    401: 'Credenciais ou token inválidos',
    403: 'Acesso negado',
    404: 'Recurso não encontrado',
    409: 'Conflito com o estado atual',
  };
  for (const status of o.errors || []) {
    responses[status] = { description: errorDescriptions[status], ...json(errorResponse) };
  }
  // Valem para toda rota: o limitador geral e o error handler respondem no envelope de erro
  responses[429] = { description: 'Limite de requisições excedido', ...json(errorResponse) };
  responses[500] = { description: 'Erro interno do servidor', ...json(errorResponse) };

  const request: RouteRequest = {};
  if (o.body) request.body = json(o.body);
  if (o.query) request.query = o.query as z.AnyZodObject;
  if (o.params) request.params = o.params;

  registry.registerPath({
    method: o.method,
    path: o.path,
    tags: [o.tag],
    summary: o.summary,
    security: auth ? [{ bearerAuth: [] }] : [],
    request,
    responses: responses as never,
  });
}

export const ok = (schema: z.ZodTypeAny) => ({ status: 200 as const, schema });
export const created = (schema: z.ZodTypeAny = wrapSuccess()) => ({
  status: 201 as const,
  schema,
});
export const nullData = wrapSuccess(z.null());
