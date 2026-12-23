import { refreshTokenRepository } from '@modules/auth/repositories/refresh-token.repository';
import { logoutAllUseCase } from '@modules/auth/use-cases/logout-all.use-case';
import { purgeExpiredRefreshTokensUseCase } from '@modules/auth/use-cases/purge-expired-refresh-tokens.use-case';

jest.mock('@modules/auth/repositories/refresh-token.repository');

describe('refresh token housekeeping', () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  describe('logoutAllUseCase', () => {
    it('revokes every refresh token of the user and reports how many', async () => {
      (refreshTokenRepository.deleteByUserId as jest.Mock).mockResolvedValue(3);

      const result = await logoutAllUseCase('user-1');

      expect(refreshTokenRepository.deleteByUserId).toHaveBeenCalledWith('user-1');
      expect(result).toEqual({ revoked: 3 });
    });
  });

  describe('purgeExpiredRefreshTokensUseCase', () => {
    it('deletes the expired refresh tokens', async () => {
      (refreshTokenRepository.deleteExpired as jest.Mock).mockResolvedValue(5);

      await purgeExpiredRefreshTokensUseCase();

      expect(refreshTokenRepository.deleteExpired).toHaveBeenCalledTimes(1);
    });
  });
});
