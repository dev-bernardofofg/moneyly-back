import type { IPlaceRow } from '@modules/transaction';
import { PLACES_LIMIT } from '../overview.constants';
import type { IPlace } from '../overview.types';
import { isCardRefund } from './card-refund';
import { placeName } from './place-name';

const placeKey = (name: string): string =>
  name
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/ /g, '')
    .toLowerCase();

const wordCount = (name: string): number => name.split(' ').length;

export const groupPlaces = (rows: IPlaceRow[]): IPlace[] => {
  const places = new Map<string, IPlace>();
  for (const row of rows) {
    const { title, type, amount } = row;
    const isRefund = isCardRefund(row);
    if (type === 'income' && !isRefund) continue;
    const name = placeName(title);
    const key = placeKey(name);
    let place = places.get(key);
    if (!place) place = { name, amount: 0, count: 0 };
    places.set(key, place);
    // A escrita separada é a legível; no empate fica a da compra mais recente, a primeira lida.
    if (wordCount(name) > wordCount(place.name)) place.name = name;
    if (isRefund) place.amount -= amount;
    else {
      place.amount += amount;
      place.count += 1;
    }
  }
  return [...places.values()]
    .filter((place) => place.amount > 0)
    .sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name, 'pt-BR'))
    .slice(0, PLACES_LIMIT);
};
