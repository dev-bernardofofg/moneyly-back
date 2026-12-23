import { z } from 'zod';

export const createCompanySchema = z.object({
  name: z.string().min(1).max(100),
  hourlyRate: z
    .number()
    .int('O valor deve ser em centavos (inteiro).')
    .positive('hourlyRate deve ser positivo')
    .max(999999999, 'O valor não pode ser maior que R$ 9.999.999,99.'),
});

export const updateCompanySchema = z.object({
  name: z.string().min(1).max(100).optional(),
  hourlyRate: z
    .number()
    .int('O valor deve ser em centavos (inteiro).')
    .positive('hourlyRate deve ser positivo')
    .max(999999999, 'O valor não pode ser maior que R$ 9.999.999,99.')
    .optional(),
});
