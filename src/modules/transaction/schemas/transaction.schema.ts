import { centsInput } from '@core/schemas/cents.schema';
import { isAfterTodaySp, isWithinYearsOfToday } from '@core/helpers/dates';
import {
  BUSINESS_DATE_MAX_FUTURE_YEARS,
  BUSINESS_DATE_MAX_PAST_YEARS,
} from '@core/helpers/dates.constants';
import { MAX_AMOUNT_CENTS, MAX_AMOUNT_MESSAGE } from '@core/helpers/amount.constants';
import { idempotencyKeyField } from '@core/schemas/idempotency-key.schema';
import { z } from 'zod';
import { MAX_TAG_LENGTH, MAX_TAGS } from '../transaction.constants';

export const transactionSchema = z.object({
  type: z.enum(['income', 'expense'], {
    required_error:
      "O tipo da transação é obrigatório. Escolha 'income' (receita) ou 'expense' (despesa).",
    invalid_type_error: "Tipo inválido. Use 'income' para receitas ou 'expense' para despesas.",
  }),
  title: z
    .string({
      required_error: 'O título da transação é obrigatório.',
      invalid_type_error: 'O título deve ser um texto.',
    })
    .min(1, 'O título deve ter pelo menos 1 caractere.')
    .max(100, 'O título pode ter no máximo 100 caracteres.'),
  amount: centsInput
    .pipe(
      z
        .number({ invalid_type_error: 'O valor deve ser um número válido.' })
        .positive('O valor deve ser maior que zero.')
        .int('O valor deve ser em centavos (inteiro).')
        .max(MAX_AMOUNT_CENTS, MAX_AMOUNT_MESSAGE)
    )
    .describe(
      'Valor em centavos: inteiro positivo até 999999999. Texto só com dígitos também é aceito.'
    ),
  category: z
    .string({
      required_error: 'A categoria é obrigatória.',
      invalid_type_error: 'A categoria deve ser um texto.',
    })
    .uuid('O ID da categoria deve ser um UUID válido.')
    .min(1, 'Selecione uma categoria para a transação.'),
  periodId: z.string().uuid('O ID do período deve ser um UUID válido.').optional(),
  accountId: z.string().uuid('O ID da conta deve ser um UUID válido.').optional(),
  description: z.string().max(500, 'A descrição pode ter no máximo 500 caracteres.').optional(),
  date: z
    .string()
    .optional()
    .refine((value) => !value || !isAfterTodaySp(value), {
      message: 'A data não pode ser no futuro. Use uma data de hoje ou anterior.',
    })
    .refine(
      (value) =>
        !value ||
        isWithinYearsOfToday(value, BUSINESS_DATE_MAX_PAST_YEARS, BUSINESS_DATE_MAX_FUTURE_YEARS),
      { message: `A data deve estar nos últimos ${BUSINESS_DATE_MAX_PAST_YEARS} anos.` }
    ),
  tags: z
    .array(
      z
        .string({ invalid_type_error: 'Cada tag deve ser um texto.' })
        .trim()
        .toLowerCase()
        .min(1, 'A tag não pode ser vazia.')
        .max(MAX_TAG_LENGTH, `Cada tag pode ter no máximo ${MAX_TAG_LENGTH} caracteres.`),
      { invalid_type_error: 'As tags devem ser uma lista.' }
    )
    .max(MAX_TAGS, `Use no máximo ${MAX_TAGS} tags.`)
    .transform((tags) => [...new Set(tags)])
    .optional(),
});

export const createTransactionSchema = transactionSchema.extend({
  idempotencyKey: idempotencyKeyField,
});

export const transactionUpdateSchema = transactionSchema.partial().extend({
  // Recorrência que o lançamento paga. Um id só é aceito em entrada (salário); null também desliga
  // uma saída paga.
  recurringTransactionId: z
    .string()
    .uuid('O ID da recorrência deve ser um UUID válido.')
    .nullable()
    .optional(),
});
