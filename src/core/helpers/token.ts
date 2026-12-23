import { createHmac, randomBytes, timingSafeEqual } from 'crypto';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import {
  ACCESS_TOKEN_AUDIENCE,
  ACCESS_TOKEN_EXPIRES_IN,
  ACCESS_TOKEN_ISSUER,
  JWT_ALGORITHM,
} from './token.constants';
import { AccessTokenPayload } from './token.types';

export const generateAccessToken = (userId: string): string => {
  return jwt.sign({ userId }, env.JWT_SECRET, {
    algorithm: JWT_ALGORITHM,
    expiresIn: ACCESS_TOKEN_EXPIRES_IN,
    issuer: ACCESS_TOKEN_ISSUER,
    audience: ACCESS_TOKEN_AUDIENCE,
  });
};

export const generateRefreshToken = (): string => {
  return randomBytes(64).toString('hex');
};

// HMAC-SHA256 com REFRESH_TOKEN_PEPPER (ou JWT_SECRET, se não definido) como pepper. Determinístico → permite
// lookup direto por índice. Refresh tokens já são 512 bits de entropia
// (randomBytes), não precisam de slow-hash tipo bcrypt.
export const hashRefreshToken = (token: string): string => {
  return createHmac('sha256', env.REFRESH_TOKEN_PEPPER).update(token).digest('hex');
};

export const verifyRefreshToken = (token: string, hashedToken: string): boolean => {
  const expected = hashRefreshToken(token);
  const a = Buffer.from(expected, 'hex');
  const b = Buffer.from(hashedToken, 'hex');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
};

export const verifyAccessToken = (token: string): AccessTokenPayload => {
  const decoded = jwt.verify(token, env.JWT_SECRET, {
    algorithms: [JWT_ALGORITHM],
    issuer: ACCESS_TOKEN_ISSUER,
    audience: ACCESS_TOKEN_AUDIENCE,
  });
  if (
    typeof decoded !== 'object' ||
    decoded === null ||
    !('userId' in decoded) ||
    typeof decoded.userId !== 'string'
  ) {
    throw new Error('Token payload inválido');
  }
  return { userId: decoded.userId };
};
