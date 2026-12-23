import { refreshTokenRepository } from '../repositories/refresh-token.repository';

export const purgeExpiredRefreshTokensUseCase = async (): Promise<void> => {
  await refreshTokenRepository.deleteExpired();
};
