import {
  HTML_TAG_PATTERN,
  JAVASCRIPT_URL_PATTERN,
  LEGACY_ANGLE_BRACKETS_PATTERN,
  LEGACY_EVENT_HANDLER_PATTERN,
  LEGACY_SCRIPT_PATTERN,
  MAX_SANITIZE_PASSES,
} from './sanitize.constants';

const stripMarkup = (value: string): string =>
  value.replace(HTML_TAG_PATTERN, '').replace(JAVASCRIPT_URL_PATTERN, '');

// Repete até estabilizar ("<<b>script>" vira "<script>" na primeira passada). Se ainda mudar
// depois do teto, o aninhamento é hostil: remove todo < e >.
export const sanitizeString = (value: string): string => {
  let current = value.trim();

  for (let pass = 0; pass < MAX_SANITIZE_PASSES; pass += 1) {
    const next = stripMarkup(current);
    if (next === current) return current.trim();
    current = next;
  }

  return stripMarkup(current).replace(LEGACY_ANGLE_BRACKETS_PATTERN, '').trim();
};

// Sanitização antiga, aplicada a toda string (senha inclusa) antes do hash. Existe só para o
// login aceitar hashes gravados a partir da senha já alterada por ela.
export const legacySanitizeString = (value: string): string =>
  value
    .trim()
    .replace(LEGACY_ANGLE_BRACKETS_PATTERN, '')
    .replace(JAVASCRIPT_URL_PATTERN, '')
    .replace(LEGACY_EVENT_HANDLER_PATTERN, '')
    .replace(LEGACY_SCRIPT_PATTERN, '');
