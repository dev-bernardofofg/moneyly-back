import { z } from 'zod';

export const createCompanySchema = z.object({
  name: z.string().min(1).max(100),
  hourlyRate: z
    .number()
    .int('O valor deve ser em centavos (inteiro).')
    .positive('hourlyRate deve ser positivo'),
});

export const updateCompanySchema = z.object({
  name: z.string().min(1).max(100).optional(),
  hourlyRate: z
    .number()
    .int('O valor deve ser em centavos (inteiro).')
    .positive('hourlyRate deve ser positivo')
    .optional(),
});
