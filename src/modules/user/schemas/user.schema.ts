import { z } from 'zod';
import { spDayString, spMidnight } from '@core/helpers/dates';
import { DATE_ONLY_PATTERN } from '../user.constants';

// Dia do calendário que existe: 2026-02-30 não vira 02/03.
const calendarDay = (message: string) =>
  z
    .string()
    .regex(DATE_ONLY_PATTERN, message)
    .refine((value) => spDayString(spMidnight(value)) === value, message);

export const updateFinancialPeriodSchema = z
  .object({
    financialDayStart: z
      .number()
      .min(1, 'Dia de início deve ser entre 1 e 31')
      .max(31, 'Dia de início deve ser entre 1 e 31'),
    financialDayEnd: z
      .number()
      .min(1, 'Dia de fim deve ser entre 1 e 31')
      .max(31, 'Dia de fim deve ser entre 1 e 31'),
  })
  .refine(
    (data) => {
      if (data.financialDayStart === data.financialDayEnd) {
        return true;
      }

      if (data.financialDayStart > data.financialDayEnd) {
        return true;
      }

      return data.financialDayStart < data.financialDayEnd;
    },
    {
      message:
        'Período financeiro inválido. Exemplos válidos: dia 5 a dia 5, dia 1 a dia 31, dia 15 a dia 14',
      path: ['financialDayEnd'],
    }
  );

export const updateIncomeAndPeriodSchema = z
  .object({
    financialDayStart: z
      .number()
      .min(1, 'Dia de início deve ser entre 1 e 31')
      .max(31, 'Dia de início deve ser entre 1 e 31'),
    financialDayEnd: z
      .number()
      .min(1, 'Dia de fim deve ser entre 1 e 31')
      .max(31, 'Dia de fim deve ser entre 1 e 31'),
  })
  .refine(
    (data) => {
      if (data.financialDayStart === data.financialDayEnd) {
        return true;
      }

      if (data.financialDayStart > data.financialDayEnd) {
        return true;
      }

      return data.financialDayStart < data.financialDayEnd;
    },
    {
      message:
        'Período financeiro inválido. Exemplos válidos: dia 5 a dia 5, dia 1 a dia 31, dia 15 a dia 14',
      path: ['financialDayEnd'],
    }
  );

// Último dia inclusivo; data prevista exclusiva, como o endDate (o último dia exibido é o anterior).
export const closeFinancialPeriodSchema = z.object({
  lastDay: calendarDay('O último dia deve ser uma data no formato AAAA-MM-DD.'),
  expectedEnd: calendarDay('A data prevista deve ser uma data no formato AAAA-MM-DD.'),
});

export const adjustExpectedEndSchema = z.object({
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
