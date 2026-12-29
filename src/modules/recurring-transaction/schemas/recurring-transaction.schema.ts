import { centsInput } from '@core/schemas/cents.schema';
import { DATE_ONLY_RE, isWithinYearsOfToday, spMidnight } from '@core/helpers/dates';
import {
  BUSINESS_DATE_MAX_FUTURE_YEARS,
  BUSINESS_DATE_MAX_PAST_YEARS,
  BUSINESS_DATE_WINDOW_MESSAGE,
} from '@core/helpers/dates.constants';
import { MAX_AMOUNT_CENTS, MAX_AMOUNT_MESSAGE } from '@core/helpers/amount.constants';
import { idempotencyKeyField, idempotencyKeyString } from '@core/schemas/idempotency-key.schema';
import { z } from 'zod';
import {
  MAX_SUGGESTION_BATCH,
  MAX_SUGGESTION_KEY_LENGTH,
  MAX_TOTAL_INSTALLMENTS,
} from '../recurring-transaction.constants';

const isWithinDateWindow = (value: string) =>
  isWithinYearsOfToday(value, BUSINESS_DATE_MAX_PAST_YEARS, BUSINESS_DATE_MAX_FUTURE_YEARS);

const isDayOrIsoDateTime = (value: string) =>
  DATE_ONLY_RE.test(value) || z.string().datetime().safeParse(value).success;

const businessDateString = (message: string, requiredMessage?: string) =>
  z
    .string({ required_error: requiredMessage })
    .refine(isDayOrIsoDateTime, { message })
    .refine(isWithinDateWindow, BUSINESS_DATE_WINDOW_MESSAGE);

const amountField = centsInput.pipe(
  z
    .number({ invalid_type_error: 'O valor deve ser um número válido.' })
    .positive('O valor deve ser maior que zero.')
    .int('O valor deve ser em centavos (inteiro).')
    .max(MAX_AMOUNT_CENTS, MAX_AMOUNT_MESSAGE)
);

const recurringTransactionBaseSchema = z.object({
  type: z.enum(['income', 'expense'], {
    required_error: "O tipo é obrigatório. Use 'income' ou 'expense'.",
  }),
  title: z
    .string({ required_error: 'O título é obrigatório.' })
    .min(1, 'O título deve ter pelo menos 1 caractere.')
    .max(100, 'O título pode ter no máximo 100 caracteres.'),
  amount: amountField,
  categoryId: z
    .string({ required_error: 'A categoria é obrigatória.' })
    .uuid('O ID da categoria deve ser um UUID válido.'),
  frequency: z.enum(['daily', 'weekly', 'monthly', 'yearly'], {
    required_error: 'A frequência é obrigatória.',
  }),
  // Ausente/null = conta padrão.
  accountId: z.string().uuid('O ID da conta deve ser um UUID válido.').nullable().optional(),
  dayOfMonth: z
    .number()
    .int()
    .min(1, 'O dia do mês deve ser entre 1 e 31.')
    .max(31, 'O dia do mês deve ser entre 1 e 31.')
    .optional(),
  dayOfWeek: z
    .number()
    .int()
    .min(0, 'O dia da semana deve ser entre 0 (domingo) e 6 (sábado).')
    .max(6, 'O dia da semana deve ser entre 0 (domingo) e 6 (sábado).')
    .optional(),
  description: z.string().max(500, 'A descrição pode ter no máximo 500 caracteres.').optional(),
  totalInstallments: z
    .number()
    .int()
    .min(1, 'O número de parcelas deve ser pelo menos 1.')
    .max(
      MAX_TOTAL_INSTALLMENTS,
      `O número de parcelas pode ser no máximo ${MAX_TOTAL_INSTALLMENTS}.`
    )
    .optional(),
  // Dia de calendário (AAAA-MM-DD) vale como meia-noite de SP; o ISO com Z em 00:00 UTC viraria o dia anterior.
  startDate: businessDateString('A data de início deve ser AAAA-MM-DD ou uma data ISO 8601 válida.')
    .optional()
    .transform((val) => {
      if (!val) return undefined;
      if (DATE_ONLY_RE.test(val)) return spMidnight(val);
      return new Date(val);
    }),
});

export const recurringTransactionSchema = recurringTransactionBaseSchema.extend({
  idempotencyKey: idempotencyKeyField,
});

export const recurringTransactionUpdateSchema = recurringTransactionBaseSchema
  .omit({ type: true })
  .partial()
  .extend({
    isActive: z.boolean().optional(),
  });

export const recurringTransactionQuerySchema = z.object({
  includeInactive: z
    .string()
    .optional()
    .transform((val) => val === 'true'),
  page: z
    .string()
    .optional()
    .transform((val) => (val ? Number(val) : undefined))
    .refine((val) => !val || val > 0, 'Página deve ser maior que 0'),
  limit: z
    .string()
    .optional()
    .transform((val) => (val ? Number(val) : undefined))
    .refine((val) => !val || (val > 0 && val <= 100), 'Limite deve ser entre 1 e 100'),
});

export const fromSubscriptionSchema = z.object({
  title: z
    .string({ required_error: 'O título é obrigatório.' })
    .min(1, 'O título deve ter pelo menos 1 caractere.')
    .max(100, 'O título pode ter no máximo 100 caracteres.'),
  amount: amountField,
  categoryId: z
    .string({ required_error: 'A categoria é obrigatória.' })
    .uuid('O ID da categoria deve ser um UUID válido.'),
  cadence: z.enum(['weekly', 'monthly', 'yearly'], {
    required_error: "A cadência é obrigatória. Use 'weekly', 'monthly' ou 'yearly'.",
  }),
  nextEstimatedDate: z
    .string({ required_error: 'A data estimada da próxima cobrança é obrigatória.' })
    .datetime({ message: 'A data estimada deve ser uma data válida no formato ISO 8601.' })
    .refine(isWithinDateWindow, BUSINESS_DATE_WINDOW_MESSAGE)
    .transform((val) => new Date(val)),
  description: z.string().max(500, 'A descrição pode ter no máximo 500 caracteres.').optional(),
  idempotencyKey: idempotencyKeyField,
});

const fromSuggestionItemSchema = recurringTransactionBaseSchema
  .pick({
    type: true,
    title: true,
    amount: true,
    categoryId: true,
    dayOfMonth: true,
    dayOfWeek: true,
  })
  .extend({
    key: z
      .string({ required_error: 'A chave da sugestão é obrigatória.' })
      .trim()
      .min(1, 'A chave da sugestão é obrigatória.')
      .max(
        MAX_SUGGESTION_KEY_LENGTH,
        `A chave da sugestão pode ter no máximo ${MAX_SUGGESTION_KEY_LENGTH} caracteres.`
      ),
    accountId: z
      .string({ required_error: 'A conta é obrigatória.' })
      .uuid('O ID da conta deve ser um UUID válido.'),
    frequency: z.enum(['weekly', 'monthly', 'yearly'], {
      required_error: "A frequência é obrigatória. Use 'weekly', 'monthly' ou 'yearly'.",
    }),
    lastDate: businessDateString(
      'A data da última cobrança deve ser AAAA-MM-DD ou uma data ISO 8601 válida.',
      'A data da última cobrança é obrigatória.'
    ).transform(spMidnight),
    idempotencyKey: idempotencyKeyString('A chave de idempotência é obrigatória.').describe(
      'Chave gerada pelo cliente (ex.: UUID), uma por item. Reenviar o lote com as mesmas chaves devolve as recorrências já criadas.'
    ),
  });

export const fromSuggestionsSchema = z.object({
  items: z
    .array(fromSuggestionItemSchema, { required_error: 'Os itens são obrigatórios.' })
    .min(1, 'Envie pelo menos 1 item.')
    .max(MAX_SUGGESTION_BATCH, `Envie no máximo ${MAX_SUGGESTION_BATCH} itens.`)
    // Chave repetida: o segundo insert conflita com o primeiro e o item some sem erro.
    .refine(
      (items) => new Set(items.map((item) => item.idempotencyKey)).size === items.length,
      'Cada item precisa de uma chave de idempotência própria.'
    ),
});
