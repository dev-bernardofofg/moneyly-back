// Campos que nunca passam pela sanitização: o texto é o segredo, qualquer alteração muda o hash.
export const UNSANITIZED_FIELDS: readonly string[] = ['password'];

export const SCRIPT_ELEMENT_PATTERN = /<script\b[^>]*>[\s\S]*?<\/script\s*>/gi;

// Tag HTML de verdade: "<" seguido de letra, "/" ou "!". Comparações como "a < b" ficam intactas.
export const HTML_TAG_PATTERN = /<[a-z/!][^>]*(?:>|$)/gi;

export const JAVASCRIPT_URL_PATTERN = /javascript:/gi;

export const LEGACY_ANGLE_BRACKETS_PATTERN = /[<>]/g;
export const LEGACY_EVENT_HANDLER_PATTERN = /on\w+=/gi;
export const LEGACY_SCRIPT_PATTERN = /<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi;
