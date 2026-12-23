export const AUTH_RATE_LIMIT_MAX = 10;

// O front dispara um refresh a cada access token expirado (15 min), por aba.
export const REFRESH_RATE_LIMIT_MAX = 30;

export const AUTH_RATE_LIMIT_MESSAGE = 'Muitas tentativas de login. Tente novamente em 15 minutos.';
export const API_RATE_LIMIT_MESSAGE = 'Muitas requisições. Tente novamente em 15 minutos.';
export const RATE_LIMITED_STATUS = 429;
