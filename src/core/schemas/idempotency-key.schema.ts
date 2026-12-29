import { z } from 'zod';
import { IDEMPOTENCY_KEY_MAX_LENGTH } from './idempotency-key.constants';

export const idempotencyKeyString = (requiredMessage?: string) =>
  z
    .string({ required_error: requiredMessage })
    .trim()
    .min(1, 'A chave de idempotência não pode ser vazia.')
    .max(
      IDEMPOTENCY_KEY_MAX_LENGTH,
      `A chave de idempotência pode ter no máximo ${IDEMPOTENCY_KEY_MAX_LENGTH} caracteres.`
    );

// Opcional: cliente antigo não manda e grava como sempre. Quem manda recebe a linha original no reenvio.
export const idempotencyKeyField = idempotencyKeyString()
  .optional()
  .describe(
    'Chave gerada pelo cliente por envio (ex.: UUID). Reenviar a mesma chave devolve o registro já criado em vez de duplicar.'
  );
