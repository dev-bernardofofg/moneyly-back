import { z } from 'zod';

export const sgsResponseSchema = z.array(
  z.object({
    data: z.string().regex(/^\d{2}\/\d{2}\/\d{4}$/),
    valor: z.string().regex(/^\d+(\.\d+)?$/),
  })
);
