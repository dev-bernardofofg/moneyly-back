import { spMidnight } from '@core/helpers/dates';
import { MAX_AMOUNT_CENTS, MAX_AMOUNT_MESSAGE } from '@core/helpers/amount.constants';
import { z } from 'zod';

const dayOfMonth = (label: string) =>
  z
    .number({ invalid_type_error: `O dia de ${label} deve ser um número.` })
    .int()
    .min(1, `O dia de ${label} deve ser entre 1 e 31.`)
    .max(31, `O dia de ${label} deve ser entre 1 e 31.`);

const name = z
  .string({ required_error: 'O nome é obrigatório.' })
  .trim()
  .min(1, 'O nome é obrigatório.')
  .max(60, 'O nome pode ter no máximo 60 caracteres.');

// Saldo da conta corrente numa data: as transações anteriores a ela já estão no saldo.
const openingBalance = z
  .number({ invalid_type_error: 'O saldo deve ser um número.' })
  .int('O saldo deve ser em centavos (inteiro).')
  .min(-MAX_AMOUNT_CENTS)
  .max(MAX_AMOUNT_CENTS);
const openingBalanceDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'A data do saldo deve estar no formato AAAA-MM-DD.')
  .refine(
    (value) => spMidnight(value) <= spMidnight(new Date()),
    'A data do saldo não pode ser futura.'
  )
  .transform((value) => spMidnight(value));

// Pontos do CDI (100 = 100% do CDI). Só caixinha.
const cdiPercent = z
  .number({ invalid_type_error: 'O percentual do CDI deve ser um número.' })
  .int('O percentual do CDI deve ser inteiro.')
  .min(1, 'O percentual do CDI deve ser entre 1 e 300.')
  .max(300, 'O percentual do CDI deve ser entre 1 e 300.');

const creditLimit = z
  .number({ invalid_type_error: 'O limite deve ser um número.' })
  .int('O limite deve ser em centavos (inteiro).')
  .positive('O limite deve ser maior que zero.')
  .max(MAX_AMOUNT_CENTS, 'O limite não pode ser maior que R$ 9.999.999,99.');

export const createAccountSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('checking'),
    name,
    openingBalance: openingBalance.optional(),
    openingBalanceDate: openingBalanceDate.optional(),
  }),
  z.object({
    type: z.literal('savings'),
    name,
    openingBalance: openingBalance.optional(),
    openingBalanceDate: openingBalanceDate.optional(),
    cdiPercent: cdiPercent.optional(),
  }),
  z.object({
    type: z.literal('credit_card'),
    name,
    closingDay: dayOfMonth('fechamento'),
    dueDay: dayOfMonth('vencimento'),
    creditLimit: creditLimit.optional(),
  }),
]);

// Tipo não muda depois de criado: cartão e conta têm regras de período diferentes.
export const updateAccountSchema = z
  .object({
    name: name.optional(),
    closingDay: dayOfMonth('fechamento').optional(),
    dueDay: dayOfMonth('vencimento').optional(),
    // null remove o limite.
    creditLimit: creditLimit.nullable().optional(),
    openingBalance: openingBalance.optional(),
    // null remove o saldo inicial.
    openingBalanceDate: openingBalanceDate.nullable().optional(),
    // null remove a estimativa de rendimento.
    cdiPercent: cdiPercent.nullable().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, 'Informe ao menos um campo para atualizar.');

const billDueDate = z
  .string({ required_error: 'Informe o vencimento da fatura.' })
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'O vencimento deve estar no formato AAAA-MM-DD.');

export const markBillPaidSchema = z.object({ dueDate: billDueDate });

export const openBillSchema = z.object({
  amount: z
    .number({
      required_error: 'Informe o valor da fatura.',
      invalid_type_error: 'O valor deve ser um número.',
    })
    .int('O valor deve ser em centavos (inteiro).')
    .min(0, 'O valor não pode ser negativo.')
    .max(MAX_AMOUNT_CENTS, MAX_AMOUNT_MESSAGE),
});

export const billPaymentParamsSchema = z.object({
  id: z.string().uuid('O ID deve ser um UUID válido.'),
  dueDate: billDueDate,
});
