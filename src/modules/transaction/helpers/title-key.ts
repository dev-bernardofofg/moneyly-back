import type { KeyedRecurrence } from '../transaction.types';
import {
  TITLE_KEY_ACCENTS,
  TITLE_KEY_NON_LETTERS,
  TITLE_KEY_WORD_WITH_DIGIT,
} from '../transaction.constants';
import { placeName } from './place-name';

export const titleKey = (title: string): string =>
  placeName(title)
    .toLowerCase()
    .normalize('NFD')
    .replace(TITLE_KEY_ACCENTS, '')
    .replace(TITLE_KEY_WORD_WITH_DIGIT, ' ')
    .replace(TITLE_KEY_NON_LETTERS, ' ')
    .trim();

export const recurrenceKey = (recurrence: KeyedRecurrence): string => {
  if (recurrence.statementKey) return recurrence.statementKey;
  return titleKey(recurrence.title);
};
