import type { NextFunction, Request, Response } from 'express';

// Resposta autenticada (saldo, transações, CSV) não pode ficar no cache HTTP do navegador: em
// aparelho compartilhado ela sobrevive ao logout.
export const noStore = (_req: Request, res: Response, next: NextFunction) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
};
