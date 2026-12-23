import { z } from 'zod';
import { DATE_ONLY_RE, spDayString, spMidnight } from '@core/helpers/dates';

// Dia que não existe (2026-02-30, 2026-13-01) vira Invalid Date, e formatá-lo lança RangeError.
// O refine roda mesmo com o regex reprovado: formato errado fica só com o erro do regex.
const isCalendarDay = (value: string) => {
  if (!DATE_ONLY_RE.test(value)) return true;
  const midnight = spMidnight(value);
  if (Number.isNaN(midnight.getTime())) return false;
  return spDayString(midnight) === value;
};

const calendarDay = (message: string) =>
  z.string().regex(DATE_ONLY_RE, message).refine(isCalendarDay, message);

// Qualquer par de dias é válido: início maior que o fim vira o período que atravessa o mês.
const periodDaysSchema = z.object({
  financialDayStart: z
    .number()
    .int('Dia de início deve ser um número inteiro')
    .min(1, 'Dia de início deve ser entre 1 e 31')
    .max(31, 'Dia de início deve ser entre 1 e 31'),
  financialDayEnd: z
    .number()
    .int('Dia de fim deve ser um número inteiro')
    .min(1, 'Dia de fim deve ser entre 1 e 31')
    .max(31, 'Dia de fim deve ser entre 1 e 31'),
});

export const updateFinancialPeriodSchema = periodDaysSchema;

export const updateIncomeAndPeriodSchema = periodDaysSchema;

// Último dia inclusivo; data prevista exclusiva, como o endDate (o último dia exibido é o anterior).
export const closeFinancialPeriodSchema = z.object({
  lastDay: calendarDay('O último dia deve ser uma data no formato AAAA-MM-DD.'),
  expectedEnd: calendarDay('A data prevista deve ser uma data no formato AAAA-MM-DD.'),
});

export const adjustExpectedEndSchema = z.object({
  expectedEnd: calendarDay('A data prevista deve ser uma data no formato AAAA-MM-DD.'),
});

export const startFinancialPeriodSchema = z.object({
  startDate: calendarDay('O início do período deve ser uma data no formato AAAA-MM-DD.'),
  expectedEnd: calendarDay('A data prevista deve ser uma data no formato AAAA-MM-DD.'),
});

export const periodIdParamSchema = z.object({
  periodId: z.string().uuid('ID do período inválido'),
});

export const updateUserProfileSchema = z.object({
  name: z.string().min(2, 'Nome deve ter pelo menos 2 caracteres').max(100, 'Nome muito longo'),
  email: z.string().email('Email inválido').max(100, 'Email muito longo'),
});

export const updatePasswordSchema = z
  .object({
    currentPassword: z.string().min(6, 'Senha atual deve ter pelo menos 6 caracteres'),
    newPassword: z
      .string()
      .min(6, 'Nova senha deve ter pelo menos 6 caracteres')
      .max(100, 'Nova senha muito longa'),
  })
  .refine(
    (data) => {
      return data.currentPassword !== data.newPassword;
    },
    {
      message: 'Nova senha deve ser diferente da senha atual',
      path: ['newPassword'],
    }
  );
