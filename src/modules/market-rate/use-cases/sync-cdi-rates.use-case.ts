import { spMidnight } from '@core/helpers/dates';
import { toCdiRate } from '../helpers/sgs-point';
import { CDI_HISTORY_START } from '../market-rate.constants';
import { cdiRateRepository } from '../repositories/cdi-rate.repository';
import { fetchCdiRates } from '../services/sgs.service';

export const syncCdiRates = async (): Promise<void> => {
  // A janela começa no último dia já gravado, e não no seguinte: nunca fica sem dia útil (fim de
  // semana, feriado), e o upsert absorve a repetição.
  let from = spMidnight(CDI_HISTORY_START);
  const latest = await cdiRateRepository.findLatestDate();
  if (latest) from = latest;

  const points = await fetchCdiRates(from, spMidnight(new Date()));
  await cdiRateRepository.upsertMany(points.map(toCdiRate));
};
