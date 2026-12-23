import { refreshTokenRepository } from '@modules/auth/repositories/refresh-token.repository';
import { logoutAllUseCase } from '@modules/auth/use-cases/logout-all.use-case';

jest.mock('@modules/auth/repositories/refresh-token.repository');

describe('refresh token revocation', () => {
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
});
