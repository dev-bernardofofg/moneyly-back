import { spMidnight } from '@core/helpers/dates';
import { toCdiRate } from '@modules/market-rate/helpers/sgs-point';
import { cdiRateRepository } from '@modules/market-rate/repositories/cdi-rate.repository';
import { fetchCdiRates } from '@modules/market-rate/services/sgs.service';
import { syncCdiRates } from '@modules/market-rate/use-cases/sync-cdi-rates.use-case';

jest.mock('@modules/market-rate/repositories/cdi-rate.repository');

const mockedRepo = cdiRateRepository as jest.Mocked<typeof cdiRateRepository>;
const fetchMock = jest.fn();

beforeEach(() => {
  jest.resetAllMocks();
  global.fetch = fetchMock as unknown as typeof fetch;
});

const sgsResponse = (body: unknown, status = 200) =>
  Promise.resolve({ ok: status === 200, status, json: () => Promise.resolve(body) });

describe('toCdiRate', () => {
  it('turns the SGS dd/MM/yyyy date into the São Paulo midnight of that day', () => {
    expect(toCdiRate({ data: '05/12/2026', valor: '0.055131' })).toEqual({
      date: spMidnight('2026-12-05'),
      rate: '0.055131',
    });
  });
});

describe('fetchCdiRates', () => {
  it('asks the SGS series with the dates as dd/MM/yyyy and returns the points', async () => {
    fetchMock.mockReturnValue(sgsResponse([{ data: '02/12/2026', valor: '0.05' }]));

    const points = await fetchCdiRates(spMidnight('2026-12-01'), spMidnight('2026-12-05'));

    expect(points).toEqual([{ data: '02/12/2026', valor: '0.05' }]);
    expect(fetchMock.mock.calls[0]![0]).toContain('dataInicial=01/12/2026&dataFinal=05/12/2026');
  });

  it('throws when SGS answers with an error status', async () => {
    fetchMock.mockReturnValue(sgsResponse([], 503));

    await expect(fetchCdiRates(new Date(), new Date())).rejects.toThrow('SGS respondeu 503');
  });

  it('rejects a point whose value is not a decimal number', async () => {
    fetchMock.mockReturnValue(sgsResponse([{ data: '02/12/2026', valor: 'abc' }]));

    await expect(fetchCdiRates(new Date(), new Date())).rejects.toThrow();
  });
});

describe('syncCdiRates', () => {
  it('starts from the latest stored day and upserts the converted points', async () => {
    const latest = spMidnight('2026-12-01');
    mockedRepo.findLatestDate.mockResolvedValue(latest);
    fetchMock.mockReturnValue(sgsResponse([{ data: '02/12/2026', valor: '0.05' }]));

    await syncCdiRates();

    expect(fetchMock.mock.calls[0]![0]).toContain('dataInicial=01/12/2026');
    expect(mockedRepo.upsertMany).toHaveBeenCalledWith([
      { date: spMidnight('2026-12-02'), rate: '0.05' },
    ]);
  });

  it('starts from the history start when the table is empty', async () => {
    mockedRepo.findLatestDate.mockResolvedValue(null);
    fetchMock.mockReturnValue(sgsResponse([]));

    await syncCdiRates();

    expect(fetchMock.mock.calls[0]![0]).toContain('dataInicial=01/01/2026');
  });
});
