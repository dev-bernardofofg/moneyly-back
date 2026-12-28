import { INSTALLMENT_MARK, RECEIVER_BANK } from '@modules/transaction';
import {
  PLACE_BANK_PREFIXES,
  PLACE_BRANDS,
  PLACE_COMPANY_SUFFIX,
  PLACE_CONNECTORS,
  PLACE_EDGE_DASH,
  PLACE_GLUED_WORDS,
  PLACE_INTERMEDIARY,
  PLACE_LONG_NUMBER,
  PLACE_REFUND,
} from '../overview.constants';

const collapse = (text: string): string => text.replace(/\s+/g, ' ').trim();

const withoutPrefixes = (text: string): string =>
  PLACE_BANK_PREFIXES.reduce((rest, prefix) => rest.replace(prefix, ''), text);

const withoutBankText = (title: string): string => {
  const store = collapse(title).replace(PLACE_REFUND, '$1');
  const text = collapse(store.replace(INSTALLMENT_MARK, ' '));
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

const withoutCodes = (text: string): string => {
  const clean = collapse(text.replace(PLACE_LONG_NUMBER, ' ')).replace(PLACE_EDGE_DASH, '');
  const words = clean.split(' ');
  while (words.length > 0 && PLACE_COMPANY_SUFFIX.test(words[words.length - 1]!)) words.pop();
  return words.join(' ');
};

const capitalize = (word: string, index: number): string => {
  const lower = word.toLowerCase();
  if (index > 0 && PLACE_CONNECTORS.includes(lower)) return lower;
  return lower.charAt(0).toUpperCase() + lower.slice(1);
};

// Só mexe na caixa do que veio todo em maiúsculas ou grudado.
const readable = (name: string): string => {
  const spaced = name.replace(PLACE_GLUED_WORDS, '$1 $2');
  if (spaced === name && name !== name.toUpperCase()) return name;
  return spaced.split(' ').map(capitalize).join(' ');
};

export const placeName = (title: string): string => {
  const text = placeSide(withoutBankText(title));
  const brand = PLACE_BRANDS.find(({ pattern }) => pattern.test(text));
  if (brand) return brand.name;
  const name = readable(withoutCodes(text));
  if (!name) return title;
  return name;
};
