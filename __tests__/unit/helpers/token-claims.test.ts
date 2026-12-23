import jwt from 'jsonwebtoken';
import { env } from '@core/config/env';
import { generateAccessToken, hashRefreshToken, verifyAccessToken } from '@core/helpers/token';

describe('access token claims', () => {
  it('carries issuer and audience', () => {
    const decoded = jwt.decode(generateAccessToken('user-1')) as { iss: string; aud: string };

    expect(decoded.iss).toBe('moneyly-api');
    expect(decoded.aud).toBe('moneyly-app');
  });

  it('accepts a token it issued', () => {
    expect(verifyAccessToken(generateAccessToken('user-1'))).toEqual({ userId: 'user-1' });
  });

  it('rejects a token signed with the right secret but without issuer and audience', () => {
    const token = jwt.sign({ userId: 'user-1' }, env.JWT_SECRET, { expiresIn: '15m' });

    expect(() => verifyAccessToken(token)).toThrow();
  });

  it('rejects a token for another audience', () => {
    const token = jwt.sign({ userId: 'user-1' }, env.JWT_SECRET, {
      expiresIn: '15m',
      issuer: 'moneyly-api',
      audience: 'other-app',
    });

    expect(() => verifyAccessToken(token)).toThrow();
  });

  it('rejects a token signed with another HMAC algorithm', () => {
    const token = jwt.sign({ userId: 'user-1' }, env.JWT_SECRET, {
      algorithm: 'HS512',
      expiresIn: '15m',
      issuer: 'moneyly-api',
      audience: 'moneyly-app',
    });

    expect(() => verifyAccessToken(token)).toThrow();
  });
});

describe('refresh token hash', () => {
  it('uses the dedicated pepper when it is configured', () => {
    const original = env.REFRESH_TOKEN_PEPPER;
    const before = hashRefreshToken('token');
    env.REFRESH_TOKEN_PEPPER = 'another-pepper';

    const after = hashRefreshToken('token');
    env.REFRESH_TOKEN_PEPPER = original;

    expect(after).not.toBe(before);
  });
});
