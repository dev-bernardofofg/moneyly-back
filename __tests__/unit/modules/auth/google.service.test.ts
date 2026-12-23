import { env } from '@core/config/env';
import { refreshTokenRepository } from '@modules/auth/repositories/refresh-token.repository';
import { authenticateWithGoogle } from '@modules/auth/services/google.service';
import { verifyGoogleToken } from '@modules/auth/validations/google.validation';
import { userRepository } from '@modules/user/repositories/user.repository';

jest.mock('@modules/user/repositories/user.repository');
jest.mock('@modules/auth/repositories/refresh-token.repository');
jest.mock('@modules/auth/validations/google.validation', () => ({ verifyGoogleToken: jest.fn() }));
jest.mock('@modules/category', () => ({ createDefaultPreferencesForUser: jest.fn() }));

const googleUser = {
  sub: 'google-id',
  email: 'john@example.com',
  name: 'John Doe',
  picture: 'https://example.com/avatar.png',
};
const account = { id: 'user-id', email: googleUser.email };

describe('authenticateWithGoogle', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    env.SIGN_UP_ENABLED = false;
    (verifyGoogleToken as jest.Mock).mockResolvedValue(googleUser);
    (userRepository.findByGoogleId as jest.Mock).mockResolvedValue(null);
    (userRepository.findByEmail as jest.Mock).mockResolvedValue(null);
  });

  afterAll(() => {
    env.SIGN_UP_ENABLED = true;
  });

  it('rejects an unknown Google account with 403 when sign-up is disabled', async () => {
    await expect(authenticateWithGoogle('token')).rejects.toMatchObject({
      status: 403,
      message: 'Cadastro fechado no momento.',
    });
    expect(userRepository.create).not.toHaveBeenCalled();
  });

  it('signs in an existing Google account when sign-up is disabled', async () => {
    (userRepository.findByGoogleId as jest.Mock).mockResolvedValue(account);

    await expect(authenticateWithGoogle('token')).resolves.toBe(account);
  });

  it('links Google to an existing e-mail account when sign-up is disabled', async () => {
    (userRepository.findByEmail as jest.Mock).mockResolvedValue(account);
    (userRepository.linkGoogleAccount as jest.Mock).mockResolvedValue(account);

    await expect(authenticateWithGoogle('token')).resolves.toBe(account);
    expect(refreshTokenRepository.deleteByUserId).toHaveBeenCalledWith('user-id');
  });

  it('creates the account when sign-up is enabled', async () => {
    env.SIGN_UP_ENABLED = true;
    (userRepository.create as jest.Mock).mockResolvedValue(account);

    await expect(authenticateWithGoogle('token')).resolves.toBe(account);
    expect(userRepository.create).toHaveBeenCalled();
  });

  it('keeps answering 401 when Google rejects the token', async () => {
    (verifyGoogleToken as jest.Mock).mockRejectedValue(new Error('invalid token'));

    await expect(authenticateWithGoogle('token')).rejects.toMatchObject({ status: 401 });
  });
});
