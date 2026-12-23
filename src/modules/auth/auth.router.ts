import { Router } from 'express';
import {
  createGoogleSession,
  createSession,
  createUser,
  logout,
  logoutAll,
  refreshToken,
} from './auth.controller';
import { authenticateUser } from './middlewares/auth';
import {
  googleRateLimit,
  refreshRateLimit,
  signInIpRateLimit,
  signInRateLimit,
  signUpRateLimit,
} from '@core/middlewares/security';
import { validateBody } from '@core/middlewares/validate';
import {
  createUserSchema,
  googleAuthSchema,
  loginSchema,
  refreshTokenSchema,
} from './schemas/auth.schema';

const AuthRouters: Router = Router();

// Rotas de autenticação com rate limiting
AuthRouters.post('/sign-up', signUpRateLimit, validateBody(createUserSchema), createUser);
AuthRouters.post(
  '/sign-in',
  signInIpRateLimit,
  signInRateLimit,
  validateBody(loginSchema),
  createSession
);
AuthRouters.post('/google', googleRateLimit, validateBody(googleAuthSchema), createGoogleSession);

// Rota para renovar access token
AuthRouters.post('/refresh', refreshRateLimit, validateBody(refreshTokenSchema), refreshToken);

// Rota para fazer logout (revogar refresh token)
AuthRouters.post('/logout', authenticateUser, validateBody(refreshTokenSchema), logout);

// Encerra todas as sessões do usuário (revoga todos os refresh tokens)
AuthRouters.post('/logout-all', authenticateUser, logoutAll);

export { AuthRouters };
