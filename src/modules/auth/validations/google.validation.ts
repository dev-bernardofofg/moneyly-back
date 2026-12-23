import { OAuth2Client } from 'google-auth-library';
import { env } from '@core/config/env';
import { UnauthorizedError } from '@core/errors';
import type { GoogleUserInfo } from '../auth.types';

export const googleOAuth2Client = new OAuth2Client(env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET);

export const verifyGoogleToken = async (idToken: string): Promise<GoogleUserInfo> => {
  try {
    const ticket = await googleOAuth2Client.verifyIdToken({
      idToken,
      audience: env.GOOGLE_CLIENT_ID,
    });

    const payload = ticket.getPayload();
    if (!payload) {
      throw new UnauthorizedError('Token inválido');
    }

    // Sem o e-mail verificado pelo Google, o e-mail não prova quem é o dono da conta
    if (!payload.email_verified) {
      throw new UnauthorizedError('E-mail do Google não verificado');
    }

    return {
      sub: payload.sub,
      name: payload.name || '',
      email: payload.email || '',
      picture: payload.picture || '',
    };
  } catch {
    throw new UnauthorizedError('Falha na verificação do token Google');
  }
};
