import type { z } from 'zod';
import type { sgsResponseSchema } from './schemas/sgs.schema';

export type SgsPoint = z.infer<typeof sgsResponseSchema>[number];

// Taxa do dia em % ao dia, como a série 12 publica.
export interface CdiRate {
  date: Date;
  rate: number;
}
