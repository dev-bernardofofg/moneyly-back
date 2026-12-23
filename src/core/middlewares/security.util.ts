import type { Request } from 'express';
import {
  MAX_RATE_LIMIT_EMAIL_LENGTH,
  ORIGINLESS_PUBLIC_METHODS,
  ORIGINLESS_PUBLIC_PATH_PATTERN,
} from './security.constants';

// O limitador roda antes do Zod: sem o corte, um e-mail de megabytes viraria chave do store.
export const readEmail = (req: Request): string => {
  const email: unknown = req.body && req.body.email;
  if (typeof email !== 'string') return '';
  return email.trim().toLowerCase().slice(0, MAX_RATE_LIMIT_EMAIL_LENGTH);
};

export const isOriginlessPublicRequest = (req: Request): boolean =>
  !req.headers.origin &&
  ORIGINLESS_PUBLIC_METHODS.includes(req.method) &&
  ORIGINLESS_PUBLIC_PATH_PATTERN.test(req.path);
