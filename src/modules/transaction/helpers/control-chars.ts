const NUL = String.fromCharCode(0);
const DEL = 127;
const FIRST_PRINTABLE = 32;

export const removeNul = (value: string): string => value.split(NUL).join('');

export const removeControlChars = (value: string): string =>
  [...value]
    .filter((char) => char.charCodeAt(0) >= FIRST_PRINTABLE && char.charCodeAt(0) !== DEL)
    .join('');
