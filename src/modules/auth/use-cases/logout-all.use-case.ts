import { refreshTokenRepository } from '../repositories/refresh-token.repository';

export const logoutAllUseCase = async (userId: string) => {
  const revoked = await refreshTokenRepository.deleteByUserId(userId);
  return { revoked };
};
