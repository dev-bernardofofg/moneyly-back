import { hashRefreshToken } from '@core/helpers/token';
import { refreshTokenRepository } from '@modules/auth/repositories/refresh-token.repository';
import { logoutUseCase } from '@modules/auth/use-cases/logout.use-case';

jest.mock('@modules/auth/repositories/refresh-token.repository');

describe('logoutUseCase', () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  it('revokes the session by deleting the stored token', async () => {
    (refreshTokenRepository.findByToken as jest.Mock).mockResolvedValue({
      id: 'token-1',
      userId: 'user-1',
    });

    const result = await logoutUseCase('user-1', 'raw-refresh-token');

    expect(result).toEqual({ success: true });
    expect(refreshTokenRepository.findByToken).toHaveBeenCalledWith(
      hashRefreshToken('raw-refresh-token')
    );
    expect(refreshTokenRepository.delete).toHaveBeenCalledWith('token-1');
  });

  it('rejects with 404 when the token does not exist', async () => {
    (refreshTokenRepository.findByToken as jest.Mock).mockResolvedValue(null);

    await expect(logoutUseCase('user-1', 'unknown')).rejects.toMatchObject({
      status: 404,
      message: 'Refresh token não encontrado',
    });
    expect(refreshTokenRepository.delete).not.toHaveBeenCalled();
  });

  it('does not let a user revoke the session of another user', async () => {
    (refreshTokenRepository.findByToken as jest.Mock).mockResolvedValue({
      id: 'token-1',
      userId: 'someone-else',
    });

    await expect(logoutUseCase('user-1', 'stolen-token')).rejects.toMatchObject({ status: 404 });
    expect(refreshTokenRepository.delete).not.toHaveBeenCalled();
  });
});
