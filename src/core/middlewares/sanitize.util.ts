import {
  HTML_TAG_PATTERN,
  JAVASCRIPT_URL_PATTERN,
  LEGACY_ANGLE_BRACKETS_PATTERN,
  LEGACY_EVENT_HANDLER_PATTERN,
  LEGACY_SCRIPT_PATTERN,
  SCRIPT_ELEMENT_PATTERN,
} from './sanitize.constants';

const stripMarkup = (value: string): string =>
  value
    .replace(SCRIPT_ELEMENT_PATTERN, '')
    .replace(HTML_TAG_PATTERN, '')
    .replace(JAVASCRIPT_URL_PATTERN, '');

// Repete até estabilizar: "<<b>script>" vira "<script>" depois da primeira passada.
export const sanitizeString = (value: string): string => {
  let current = value.trim();
  let previous = '';

  while (current !== previous) {
    previous = current;
    current = stripMarkup(current);
  }

  return current.trim();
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
