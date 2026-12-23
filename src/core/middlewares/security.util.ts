import type { Request } from 'express';

export const readEmail = (req: Request): string => {
  const email: unknown = req.body && req.body.email;
  if (typeof email !== 'string') return '';
  return email.trim().toLowerCase();
};
