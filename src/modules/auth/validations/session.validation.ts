import { compare } from '@core/helpers/bcrypt';
import { legacySanitizeString } from '@core/middlewares/sanitize.util';
import { HttpError } from '@core/errors/http-error';
import { userRepository } from '@modules/user';
import { authenticateWithGoogle } from '../services/google.service';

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

export const validateCreateSession = async (email: string, password: string) => {
  const user = await userRepository.findByEmail(email);
  if (!user) {
    throw new HttpError(404, 'Usuário não encontrado');
  }
  if (!user.password) {
    throw new HttpError(400, 'Conta não possui senha cadastrada');
  }

  const isMatch = await matchesPassword(password, user.password);
  if (!isMatch) {
    throw new HttpError(401, 'Senha inválida');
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
