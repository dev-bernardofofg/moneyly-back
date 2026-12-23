import { z } from 'zod';

// parseFloat aceitava "12abc" como 12 e "1,5" como 1: texto só passa se for só dígitos.
export const centsInput = z
  .union([z.string().regex(/^\d+$/, 'O valor deve ser um número inteiro em centavos.'), z.number()])
  .transform(Number);
