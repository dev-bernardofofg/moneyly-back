export const AUTH_RATE_LIMIT_MAX = 10;

// O front dispara um refresh a cada access token expirado (15 min), por aba.
export const REFRESH_RATE_LIMIT_MAX = 30;

export const AUTH_RATE_LIMIT_MESSAGE = 'Muitas tentativas de login. Tente novamente em 15 minutos.';
export const API_RATE_LIMIT_MESSAGE = 'Muitas requisições. Tente novamente em 15 minutos.';
export const RATE_LIMITED_STATUS = 429;

// Monitor de uptime e navegação direta ao Swagger não enviam Origin.
export const ORIGINLESS_PUBLIC_PATH_PATTERN = /^\/(health|api-docs(\.json|\/.*)?)\/?$/;
export const ORIGINLESS_PUBLIC_METHODS: readonly string[] = ['GET', 'HEAD'];
export const SIGN_IN_IP_RATE_LIMIT_MAX = 100;
export const MAX_RATE_LIMIT_EMAIL_LENGTH = 100;
