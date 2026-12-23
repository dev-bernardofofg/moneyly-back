/**
 * Interface pública do módulo auth.
 */
export { authenticateUser } from './middlewares/auth';
export type { AuthRequest, AuthenticatedRequest, AuthenticatedUser } from './auth.types';
export { refreshTokenRepository } from './repositories/refresh-token.repository';
