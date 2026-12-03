import type { Request } from 'express';
import type { z } from 'zod';
import type { User } from '@infra/db/schema.types';
import type {
  createSessionSchema,
  createUserSchema,
  googleAuthSchema,
  refreshTokenSchema,
} from './schemas/auth.schema';

export type AuthenticatedUser = Omit<User, 'password'>;

export interface JWTPayload {
  userId: string;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
}

export interface AuthRequest extends Request {
  user: AuthenticatedUser;
}

export interface GoogleUserInfo {
  sub: string;
  name: string;
  email: string;
  picture: string;
}

export interface UserResponse {
  id: string;
  name: string;
  email: string;
  googleId?: AuthenticatedUser['googleId'];
  avatar?: AuthenticatedUser['avatar'];
  financialDayStart: number;
  financialDayEnd: number;
  firstAccess: AuthenticatedUser['firstAccess'];
  createdAt: AuthenticatedUser['createdAt'];
}

export type CreateUserInput = z.infer<typeof createUserSchema>;
export type CreateSessionInput = z.infer<typeof createSessionSchema>;
export type GoogleAuthInput = z.infer<typeof googleAuthSchema>;
export type RefreshTokenInput = z.infer<typeof refreshTokenSchema>;
