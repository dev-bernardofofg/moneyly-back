import { env } from '@core/config/env';
import { ForbiddenError } from '@core/errors';

export const ensureSignUpEnabled = () => {
  if (!env.SIGN_UP_ENABLED) {
    throw new ForbiddenError('Cadastro fechado no momento.');
  }
};
