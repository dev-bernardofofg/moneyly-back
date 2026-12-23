import { createDefaultPreferencesForUser } from '@modules/category';
import { logger } from '@core/lib/logger';
import { userRepository } from '@modules/user';
import { ForbiddenError, UnauthorizedError } from '@core/errors';
import { refreshTokenRepository } from '../repositories/refresh-token.repository';
import { verifyGoogleToken } from '../validations/google.validation';
import { ensureSignUpEnabled } from '../validations/sign-up.validation';

export const authenticateWithGoogle = async (idToken: string) => {
  try {
    const googleUser = await verifyGoogleToken(idToken);

    let user = await userRepository.findByGoogleId(googleUser.sub);

    if (!user) {
      user = await userRepository.findByEmail(googleUser.email);

      if (user) {
        // Conta criada com senha antes do Google: a senha deixa de valer e as sessões abertas
        // caem. Sem isso, quem cadastrou o e-mail antes do dono seguiria com acesso.
        await refreshTokenRepository.deleteByUserId(user.id);
        user = await userRepository.linkGoogleAccount(user.id, {
          googleId: googleUser.sub,
          avatar: googleUser.picture,
        });
      } else {
        ensureSignUpEnabled();
        user = await userRepository.create({
          name: googleUser.name,
          email: googleUser.email,
          googleId: googleUser.sub,
          avatar: googleUser.picture,
        });

        try {
          await createDefaultPreferencesForUser(user.id);
        } catch (error) {
          logger.error('Erro ao criar categorias padrão para o usuário Google', error as Error);
        }
      }
    }

    return user;
  } catch (error) {
    if (error instanceof ForbiddenError) throw error;
    throw new UnauthorizedError('Falha na autenticação com Google');
  }
};
