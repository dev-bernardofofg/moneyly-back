import { isWithinYearsOfToday } from '@core/helpers/dates';
import { BUSINESS_DATE_MAX_PAST_YEARS } from '@core/helpers/dates.constants';
import { MAX_AMOUNT_CENTS, MAX_AMOUNT_MESSAGE } from '@core/helpers/amount.constants';
import { z } from 'zod';
import { GOAL_TARGET_DATE_MAX_YEARS } from '../goal.constants';

const isWithinTargetDateWindow = (value: string) =>
  isWithinYearsOfToday(value, BUSINESS_DATE_MAX_PAST_YEARS, GOAL_TARGET_DATE_MAX_YEARS);

const targetDateWindowMessage = `A data alvo deve estar entre ${BUSINESS_DATE_MAX_PAST_YEARS} anos atrás e ${GOAL_TARGET_DATE_MAX_YEARS} anos à frente.`;

export const createSavingsGoalSchema = z.object({
  title: z
    .string({
      required_error: 'O título do objetivo é obrigatório.',
      invalid_type_error: 'O título deve ser um texto.',
    })
    .min(1, 'O título deve ter pelo menos 1 caractere.')
    .max(100, 'O título pode ter no máximo 100 caracteres.'),
  description: z.string().max(500, 'A descrição pode ter no máximo 500 caracteres.').optional(),
  targetAmount: z
    .union([z.string(), z.number()])
    .transform((val) => {
      const num = typeof val === 'string' ? parseFloat(val) : val;
      return isNaN(num) ? 0 : num;
    })
    .pipe(
      z
        .number({ invalid_type_error: 'O valor deve ser um número válido.' })
        .positive('O valor alvo deve ser maior que zero.')
        .int('O valor deve ser em centavos (inteiro).')
        .max(MAX_AMOUNT_CENTS, MAX_AMOUNT_MESSAGE)
    ),
  targetDate: z
    .string({
      required_error: 'A data alvo é obrigatória.',
      invalid_type_error: 'A data deve ser um texto.',
    })
    .refine((val) => {
      const date = new Date(val);
      return !isNaN(date.getTime());
    }, 'A data alvo deve ser uma data válida.')
    .refine(isWithinTargetDateWindow, targetDateWindowMessage),
});

export const updateSavingsGoalSchema = z.object({
  title: z
    .string()
    .min(1, 'O título deve ter pelo menos 1 caractere.')
    .max(100, 'O título pode ter no máximo 100 caracteres.')
    .optional(),
  description: z.string().max(500, 'A descrição pode ter no máximo 500 caracteres.').optional(),
  targetAmount: z
    .union([z.string(), z.number()])
    .transform((val) => {
      const num = typeof val === 'string' ? parseFloat(val) : val;
      return isNaN(num) ? 0 : num;
    })
    .pipe(
      z
        .number()
        .positive('O valor alvo deve ser maior que zero.')
        .int('O valor deve ser em centavos (inteiro).')
        .max(MAX_AMOUNT_CENTS, MAX_AMOUNT_MESSAGE)
    )
    .optional(),
  targetDate: z
    .string()
    .refine((val) => {
      const date = new Date(val);
      return !isNaN(date.getTime());
    }, 'A data alvo deve ser uma data válida.')
    .refine(isWithinTargetDateWindow, targetDateWindowMessage)
    .optional(),
  currentAmount: z
    .union([z.string(), z.number()])
    .transform((val) => {
      const num = typeof val === 'string' ? parseFloat(val) : val;
      return isNaN(num) ? 0 : num;
    })
    .pipe(
      z
        .number()
        .int('O valor deve ser em centavos (inteiro).')
        .min(0, 'O valor atual não pode ser negativo.')
    )
    .optional(),
  isActive: z
    .boolean({
      invalid_type_error: "O campo 'isActive' deve ser verdadeiro ou falso.",
    })
    .optional(),
});

export const addAmountToGoalSchema = z.object({
  amount: z
    .union([z.string(), z.number()])
    .transform((val) => {
      const num = typeof val === 'string' ? parseFloat(val) : val;
      return isNaN(num) ? 0 : num;
    })
    .pipe(
      z
        .number({ invalid_type_error: 'O valor deve ser um número válido.' })
        .positive('O valor deve ser maior que zero.')
        .int('O valor deve ser em centavos (inteiro).')
        .max(MAX_AMOUNT_CENTS, MAX_AMOUNT_MESSAGE)
    ),
});
