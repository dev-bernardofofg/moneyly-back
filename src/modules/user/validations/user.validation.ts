import { userRepository } from '../repositories/user.repository';
import { UnauthorizedError } from '@core/errors';

export const requireUser = async (userId: string) => {
  const user = await userRepository.findById(userId);
  if (!user) throw new UnauthorizedError('Usuário não autenticado', { userId });
  return user;
};
