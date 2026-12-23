import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env';
import { ResponseHandler } from '../helpers/response-handler';

// Lido a cada requisição: o env é objeto mutável e os testes trocam NODE_ENV.
export const docsGate = (_req: Request, res: Response, next: NextFunction) => {
  if (env.NODE_ENV === 'production' && !env.API_DOCS_ENABLED) return ResponseHandler.notFound(res);
  return next();
};
