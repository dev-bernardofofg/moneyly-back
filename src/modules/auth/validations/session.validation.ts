import { compare } from '@core/helpers/bcrypt';
import { legacySanitizeString } from '@core/middlewares/sanitize.util';
import { HttpError } from '@core/errors/http-error';
import { UnauthorizedError } from '@core/errors';
import { userRepository } from '@modules/user';
import { authenticateWithGoogle } from '../services/google.service';
import { DUMMY_PASSWORD_HASH, INVALID_CREDENTIALS_MESSAGE } from '../auth.constants';

export const ensureEmailNotExists = async (email: string) => {
  const existingUser = await userRepository.findByEmail(email);

  if (existingUser) {
    throw new HttpError(409, 'Email já cadastrado');
  }
};

// Hashes anteriores a esta correção foram gerados da senha já sanitizada (sem < >, sem espaços
// nas pontas etc.). Sem essa segunda tentativa, quem tem esses caracteres na senha perde o acesso.
const matchesPassword = async (password: string, hashed: string): Promise<boolean> => {
  if (await compare(password, hashed)) return true;

  const legacyPassword = legacySanitizeString(password);
  if (legacyPassword === password) return false;

  return compare(legacyPassword, hashed);
};

// Mesma resposta para e-mail inexistente, conta só Google e senha errada. Nos dois primeiros
// casos a comparação roda contra um hash fixo, para o tempo de resposta não denunciar a conta.
export const validateCreateSession = async (email: string, password: string) => {
  const user = await userRepository.findByEmail(email);

  let storedHash = DUMMY_PASSWORD_HASH;
  if (user && user.password) storedHash = user.password;

  const isMatch = await matchesPassword(password, storedHash);
  if (!user || !user.password || !isMatch) {
    throw new UnauthorizedError(INVALID_CREDENTIALS_MESSAGE);
  }

  return user;
};

export const validateGoogleSession = async (idToken: string) => {
  const user = await authenticateWithGoogle(idToken);
  if (!user) {
    throw new HttpError(401, 'Falha na autenticação com Google');
  }
  return user;
};
