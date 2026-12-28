import { INSTALLMENT_MARK, RECEIVER_BANK } from '@modules/transaction';
import {
  PLACE_BANK_PREFIXES,
  PLACE_BRANDS,
  PLACE_CAPITAL_POSITIONS,
  PLACE_CONNECTORS,
  PLACE_CUT_PARENTHESIS,
  PLACE_EDGE_DASH,
  PLACE_GLUED_WORDS,
  PLACE_INTERMEDIARY,
  PLACE_LONG_NUMBER,
  PLACE_MIN_GLUED_PIECE,
  PLACE_PERSON_SUFFIX,
  PLACE_PERSON_TITLE,
  PLACE_REFUND,
  PLACE_STORE_SUFFIX,
} from '../overview.constants';

const collapse = (text: string): string => text.replace(/\s+/g, ' ').trim();

const withoutPrefixes = (text: string): string =>
  PLACE_BANK_PREFIXES.reduce((rest, prefix) => rest.replace(prefix, ''), text);

const withoutBankText = (title: string): string => {
  const marked = title.replace(INSTALLMENT_MARK, ' ');
  const text = collapse(marked.replace(PLACE_CUT_PARENTHESIS, ''));
  const name = withoutPrefixes(text.replace(RECEIVER_BANK, '$1'));
  if (name) return name;
  // Em "Pix - ANA LIMA", sem banco no fim, o corte do banco levaria o próprio nome.
  return withoutPrefixes(text);
};

const placeSide = (text: string): string => {
  const star = text.indexOf('*');
  if (star < 0) return text;
  const before = text.slice(0, star).trim();
  if (PLACE_INTERMEDIARY.test(before)) return text.slice(star + 1).trim();
  return before;
};

const withoutCodes = (text: string, suffix: RegExp): string => {
  let rest = collapse(text.replace(PLACE_LONG_NUMBER, ' ')).replace(PLACE_EDGE_DASH, '');
  while (suffix.test(rest)) rest = rest.replace(suffix, '').replace(PLACE_EDGE_DASH, '');
  return rest;
};

const capitalize = (word: string, index: number): string => {
  const lower = word.toLowerCase();
  if (index > 0 && PLACE_CONNECTORS.includes(lower)) return lower;
  return lower.replace(
    PLACE_CAPITAL_POSITIONS,
    (_, separator: string, letter: string) => separator + letter.toUpperCase()
  );
};

const isWholePiece = (piece: string): boolean =>
  piece.length >= PLACE_MIN_GLUED_PIECE || PLACE_CONNECTORS.includes(piece.toLowerCase());

// "KaBuM" e "McDonalds" não são palavras grudadas: sobraria pedaço curto.
const unglue = (word: string): string => {
  const spaced = word.replace(PLACE_GLUED_WORDS, '$1 $2');
  if (spaced.split(' ').every(isWholePiece)) return spaced;
  return word;
};

// Só mexe na caixa do que veio todo em maiúsculas ou grudado.
const readable = (name: string): string => {
  const spaced = name.split(' ').map(unglue).join(' ');
  if (spaced === name && name !== name.toUpperCase()) return name;
  return spaced.split(' ').map(capitalize).join(' ');
};

export const placeName = (title: string): string => {
  const store = collapse(title).replace(PLACE_REFUND, '$1');
  let suffix = PLACE_STORE_SUFFIX;
  if (PLACE_PERSON_TITLE.test(store)) suffix = PLACE_PERSON_SUFFIX;
  const text = placeSide(withoutBankText(store));
  const brand = PLACE_BRANDS.find(({ pattern }) => pattern.test(text));
  if (brand) return brand.name;
  const name = readable(withoutCodes(text, suffix));
  if (!name) return title;
  return name;
};
