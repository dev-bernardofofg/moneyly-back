import { generateAccessToken, generateRefreshToken, hashRefreshToken } from '@core/helpers/token';
import { REFRESH_TOKEN_TTL_DAYS } from '../auth.constants';
import { refreshTokenRepository } from '../repositories/refresh-token.repository';

export const issueTokenPair = async (userId: string) => {
  const accessToken = generateAccessToken(userId);
  const refreshTokenValue = generateRefreshToken();
  const hashedRefreshToken = hashRefreshToken(refreshTokenValue);

  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + REFRESH_TOKEN_TTL_DAYS);

  await refreshTokenRepository.create({
    userId,
    token: hashedRefreshToken,
    expiresAt,
  });

  return { accessToken, refreshToken: refreshTokenValue };
};
