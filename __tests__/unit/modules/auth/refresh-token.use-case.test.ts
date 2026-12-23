import { hashRefreshToken } from '@core/helpers/token';
import { refreshTokenRepository } from '@modules/auth/repositories/refresh-token.repository';
import { refreshTokenUseCase } from '@modules/auth/use-cases/refresh-token.use-case';
import { userRepository } from '@modules/user/repositories/user.repository';

jest.mock('@modules/user/repositories/user.repository');
jest.mock('@modules/auth/repositories/refresh-token.repository');

describe('refreshTokenUseCase', () => {
  const user = { id: 'user-1', email: 'ana@example.com' };
  const storedToken = { id: 'token-1', userId: 'user-1' };

  beforeEach(() => {
    jest.resetAllMocks();
  });

  it('issues a new access token for a valid refresh token', async () => {
    (refreshTokenRepository.findValidToken as jest.Mock).mockResolvedValue(storedToken);
    (userRepository.findById as jest.Mock).mockResolvedValue(user);

    const result = await refreshTokenUseCase('raw-refresh-token');

    expect(result.user).toEqual(user);
    expect(result.accessToken).toEqual(expect.any(String));
  });

  it('looks the token up by its hash, never by the raw value', async () => {
    (refreshTokenRepository.findValidToken as jest.Mock).mockResolvedValue(storedToken);
    (userRepository.findById as jest.Mock).mockResolvedValue(user);

    await refreshTokenUseCase('raw-refresh-token');

    expect(refreshTokenRepository.findValidToken).toHaveBeenCalledWith(
      hashRefreshToken('raw-refresh-token')
    );
  });

  it('rejects with 401 when the token is revoked, expired or unknown', async () => {
    (refreshTokenRepository.findValidToken as jest.Mock).mockResolvedValue(null);

    await expect(refreshTokenUseCase('revoked-token')).rejects.toMatchObject({
      status: 401,
      message: 'Refresh token inválido ou expirado',
    });
    expect(userRepository.findById).not.toHaveBeenCalled();
  });

  it('rejects with 404 when the token owner no longer exists', async () => {
    (refreshTokenRepository.findValidToken as jest.Mock).mockResolvedValue(storedToken);
    (userRepository.findById as jest.Mock).mockResolvedValue(null);

    await expect(refreshTokenUseCase('orphan-token')).rejects.toMatchObject({
      status: 404,
      message: 'Usuário não encontrado',
    });
  });
});
