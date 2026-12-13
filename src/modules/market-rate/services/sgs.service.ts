import { formatBrazilianDate } from '@core/helpers/dates';
import { SGS_BASE_URL, SGS_CDI_SERIES, SGS_TIMEOUT_MS } from '../market-rate.constants';
import type { SgsPoint } from '../market-rate.types';
import { sgsResponseSchema } from '../schemas/sgs.schema';

export const fetchCdiRates = async (from: Date, to: Date): Promise<SgsPoint[]> => {
  // Datas sem URL-encode: o SGS espera dd/MM/yyyy com as barras literais.
  const url = `${SGS_BASE_URL}.${SGS_CDI_SERIES}/dados?formato=json&dataInicial=${formatBrazilianDate(from)}&dataFinal=${formatBrazilianDate(to)}`;
  const response = await fetch(url, { signal: AbortSignal.timeout(SGS_TIMEOUT_MS) });
  if (!response.ok) throw new Error(`SGS respondeu ${response.status} em ${url}`);
  return sgsResponseSchema.parse(await response.json());
};
