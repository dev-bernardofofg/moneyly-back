// Campos que nunca passam pela sanitização: o texto é o segredo, qualquer alteração muda o hash.
export const UNSANITIZED_FIELDS: readonly string[] = ['password'];

// Tag HTML de verdade: "<" seguido de letra, "/" ou "!". Comparações como "a < b" ficam intactas.
export const HTML_TAG_PATTERN = /<[a-z/!][^>]*(?:>|$)/gi;

export const JAVASCRIPT_URL_PATTERN = /javascript:/gi;

export const LEGACY_ANGLE_BRACKETS_PATTERN = /[<>]/g;
export const LEGACY_EVENT_HANDLER_PATTERN = /on\w+=/gi;
export const LEGACY_SCRIPT_PATTERN = /<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi;

// Cada passada é linear; o teto evita custo quadrático com aninhamento hostil (corpo até 10 MB).
export const MAX_SANITIZE_PASSES = 5;
