import { MIN_SECRET_LENGTH, PLACEHOLDER_SECRETS } from './secret.constants';
import type { WeakSecretProblem } from './secret.types';

export const findWeakSecretProblem = (secret: string): WeakSecretProblem | null => {
  if (PLACEHOLDER_SECRETS.includes(secret.trim().toLowerCase())) return 'placeholder';
  if (secret.length < MIN_SECRET_LENGTH) return 'short';
  return null;
};
