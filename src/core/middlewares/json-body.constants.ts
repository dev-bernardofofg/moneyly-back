// Padrão do Express. Nenhuma rota fora da importação recebe corpo grande.
export const DEFAULT_JSON_BODY_LIMIT = '100kb';

// O extrato (OFX ou PDF em base64url, até 5 MB) viaja dentro do JSON.
export const IMPORT_JSON_BODY_LIMIT = '10mb';

export const IMPORT_PATH_PATTERN = /^\/transactions\/import(\/preview)?\/?$/;
