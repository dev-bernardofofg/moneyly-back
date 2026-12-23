import { DEFAULT_ALLOWED_ORIGINS } from './origins.constants';

export const parseAllowedOrigins = (raw: string | undefined): string[] => {
  if (!raw) return [...DEFAULT_ALLOWED_ORIGINS];

  const origins = raw
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter((origin) => origin.length > 0);

  if (origins.length === 0) return [...DEFAULT_ALLOWED_ORIGINS];
  return origins;
};
