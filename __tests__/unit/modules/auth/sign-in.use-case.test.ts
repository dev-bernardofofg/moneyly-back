import bcrypt from 'bcryptjs';
import { hash } from '@core/helpers/bcrypt';
import { hashRefreshToken } from '@core/helpers/token';
import { refreshTokenRepository } from '@modules/auth/repositories/refresh-token.repository';
import { authenticateWithGoogle } from '@modules/auth/services/google.service';
import { googleSignInUseCase } from '@modules/auth/use-cases/google-sign-in.use-case';
import { signInUseCase } from '@modules/auth/use-cases/sign-in.use-case';
import { userRepository } from '@modules/user/repositories/user.repository';

jest.mock('@modules/user/repositories/user.repository');
jest.mock('@modules/auth/repositories/refresh-token.repository');
jest.mock('@modules/auth/services/google.service', () => ({ authenticateWithGoogle: jest.fn() }));

describe('signInUseCase', () => {
  const credentials = { email: 'ana@example.com', password: 'correct-horse' };
  let storedUser: { id: string; email: string; password: string | null };

  beforeEach(async () => {
    jest.resetAllMocks();
    storedUser = { id: 'user-1', email: credentials.email, password: await hash('correct-horse') };
    (userRepository.findByEmail as jest.Mock).mockResolvedValue(storedUser);
  });

  it('returns the user and a token pair for the right password', async () => {
    const result = await signInUseCase(credentials);

    expect(result.user).toEqual(storedUser);
    expect(result.accessToken).toEqual(expect.any(String));
    expect(result.refreshToken).toEqual(expect.any(String));
  });

  it('persists only the hash of the refresh token', async () => {
    const result = await signInUseCase(credentials);

    const saved = (refreshTokenRepository.create as jest.Mock).mock.calls[0][0];
    expect(saved.userId).toBe('user-1');
    expect(saved.token).toBe(hashRefreshToken(result.refreshToken));
    expect(saved.token).not.toBe(result.refreshToken);
  });

  it('rejects with 401 on a wrong password and issues no token', async () => {
    await expect(signInUseCase({ ...credentials, password: 'wrong' })).rejects.toMatchObject({
      status: 401,
      message: 'Credenciais inválidas',
    });
    expect(refreshTokenRepository.create).not.toHaveBeenCalled();
  });

  it('answers an unknown email exactly like a wrong password', async () => {
    (userRepository.findByEmail as jest.Mock).mockResolvedValue(null);

    await expect(signInUseCase(credentials)).rejects.toMatchObject({
      status: 401,
      message: 'Credenciais inválidas',
    });
    expect(refreshTokenRepository.create).not.toHaveBeenCalled();
  });

  it('answers a Google-only account exactly like a wrong password', async () => {
    storedUser.password = null;

    await expect(signInUseCase(credentials)).rejects.toMatchObject({
      status: 401,
      message: 'Credenciais inválidas',
    });
  });

  it.each([
    ['an unknown email', null],
    ['a Google-only account', { id: 'user-2', email: 'g@example.com', password: null }],
  ])('spends a password comparison for %s', async (_label, found) => {
    (userRepository.findByEmail as jest.Mock).mockResolvedValue(found);
    const compareSpy = jest.spyOn(bcrypt, 'compare');

    await expect(signInUseCase(credentials)).rejects.toMatchObject({ status: 401 });

    expect(compareSpy).toHaveBeenCalled();
    compareSpy.mockRestore();
  });

  describe('passwords hashed while the middleware still sanitized them', () => {
    it.each([
      ['angle brackets', 'ab<c>d', 'abcd'],
      ['surrounding spaces', '  secret  ', 'secret'],
      ['an event handler look-alike', 'pre on1=x', 'pre x'],
    ])('still signs in a hash made without %s', async (_label, typed, stored) => {
      storedUser.password = await hash(stored);

      const result = await signInUseCase({ ...credentials, password: typed });

      expect(result.user).toEqual(storedUser);
    });

    it('signs in a hash made from the exact password', async () => {
      storedUser.password = await hash('ab<c>d');

      const result = await signInUseCase({ ...credentials, password: 'ab<c>d' });

      expect(result.user).toEqual(storedUser);
    });

    it('still rejects a different password', async () => {
      storedUser.password = await hash('abcd');

      await expect(signInUseCase({ ...credentials, password: 'ab<c>e' })).rejects.toMatchObject({
        status: 401,
      });
    });
  });
});

describe('googleSignInUseCase', () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  it('returns the user and a token pair when Google accepts the id token', async () => {
    const user = { id: 'user-1', email: 'ana@example.com' };
    (authenticateWithGoogle as jest.Mock).mockResolvedValue(user);

    const result = await googleSignInUseCase('google-id-token');

    expect(result.user).toEqual(user);
    expect(result.accessToken).toEqual(expect.any(String));
    expect(result.refreshToken).toEqual(expect.any(String));
    expect(refreshTokenRepository.create).toHaveBeenCalledTimes(1);
  });

  it('rejects with 401 and issues no token when the Google session is not valid', async () => {
    (authenticateWithGoogle as jest.Mock).mockResolvedValue(null);

    await expect(googleSignInUseCase('bad-token')).rejects.toMatchObject({
      status: 401,
      message: 'Falha na autenticação com Google',
    });
    expect(refreshTokenRepository.create).not.toHaveBeenCalled();
  });
});
