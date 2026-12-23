import { DrizzleQueryError } from 'drizzle-orm';
import type { ISafeLoggedError } from './logger.types';

const QUERY_FAILED_MESSAGE = 'Falha ao executar query no banco';

// A mensagem e as propriedades do DrizzleQueryError carregam o SQL e todos os parâmetros
// (e-mails, títulos de extrato, ids). Só o nome e o código SQLSTATE do cause saem no log.
export const toSafeLoggedError = (error: Error): ISafeLoggedError => {
  if (error instanceof DrizzleQueryError) {
    const safe: ISafeLoggedError = { name: 'DrizzleQueryError', message: QUERY_FAILED_MESSAGE };
    const cause = error.cause as { code?: unknown } | undefined;
    if (cause && typeof cause.code === 'string') safe.code = cause.code;
    return safe;
  }

  return { name: error.name, message: error.message };
};

export const redactQueryErrors = (_key: string, value: unknown): unknown => {
  if (value instanceof DrizzleQueryError) return toSafeLoggedError(value);
  return value;
};
