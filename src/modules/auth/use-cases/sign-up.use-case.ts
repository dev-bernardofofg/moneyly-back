import { hash } from '@core/helpers/bcrypt';
import { logger } from '@core/lib/logger';
import { createDefaultPreferencesForUser } from '@modules/category';
import { userRepository } from '@modules/user';
import { issueTokenPair } from '../services/issue-token-pair';
import { ensureEmailNotExists } from '../validations/session.validation';
import { ensureSignUpEnabled } from '../validations/sign-up.validation';
import type { CreateUserInput } from '../auth.types';

export const signUpUseCase = async ({ name, email, password }: CreateUserInput) => {
  ensureSignUpEnabled();
  await ensureEmailNotExists(email);

  const hashedPassword = await hash(password);

  const user = await userRepository.create({
    name,
    email,
    password: hashedPassword,
  });

  try {
    await createDefaultPreferencesForUser(user.id);
  } catch (error) {
    logger.error('Erro ao criar categorias padrão para o usuário', error as Error);
  }

  const tokens = await issueTokenPair(user.id);
  return { user, ...tokens };
};
