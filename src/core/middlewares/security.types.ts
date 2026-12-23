import type { Options } from 'express-rate-limit';

export type CorsCallback = (err: Error | null, allow?: boolean) => void;

export interface IRateLimitOptions extends Partial<Options> {
  max: number;
  message: string;
}
