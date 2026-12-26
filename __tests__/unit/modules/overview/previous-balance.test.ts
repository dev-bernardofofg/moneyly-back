import { logger } from '@core/lib/logger';
import { financialPeriodService } from '@modules/financial-period/financial-period.service';
import { previousEquivalentDay } from '@modules/overview/helpers/previous-equivalent-day';
import { freeBalanceSnapshotRepository } from '@modules/overview/repositories/free-balance-snapshot.repository';
import { findPreviousBalance } from '@modules/overview/use-cases/find-previous-balance.use-case';

jest.mock('@modules/financial-period/financial-period.service');
jest.mock('@modules/overview/repositories/free-balance-snapshot.repository');

const periods = financialPeriodService as jest.Mocked<typeof financialPeriodService>;
const snapshots = freeBalanceSnapshotRepository as jest.Mocked<
  typeof freeBalanceSnapshotRepository
>;

const sp = (value: string) => new Date(`${value}T03:00:00.000Z`);
const range = (start: string, end: string) => ({ startDate: sp(start), endDate: sp(end) });

beforeEach(() => {
  jest.resetAllMocks();
  periods.getRecentPeriods.mockResolvedValue([
    range('2026-12-05', '2027-01-05'),
    range('2026-11-05', '2026-12-05'),
  ]);
});

describe('previousEquivalentDay', () => {
  it.each([
    [
      'the same number of days in',
      range('2026-12-05', '2027-01-05'),
      range('2026-11-05', '2026-12-05'),
      '2026-12-25',
      '2026-11-22',
      '2026-11-25',
    ],
    [
      'the last day of a shorter period',
      range('2027-03-05', '2027-04-05'),
      range('2027-02-05', '2027-03-05'),
      '2027-04-04',
      '2027-03-01',
      '2027-03-04',
    ],
    [
      'never before the previous start',
      range('2026-12-05', '2027-01-05'),
      range('2026-11-05', '2026-12-05'),
      '2026-12-06',
      '2026-11-05',
      '2026-11-06',
    ],
  ])('takes %s', (_, current, previous, today, from, to) => {
    expect(previousEquivalentDay(current, previous, sp(today))).toEqual({
      from: sp(from),
      to: sp(to),
    });
  });

  it.each([
    ['counting the days', '2026-12-25', '2026-11-22', '2026-11-25'],
    ['clamping to the previous start', '2026-12-06', '2026-11-05', '2026-11-06'],
  ])('reduces the period starts to the São Paulo day when %s', (_, today, from, to) => {
    const late = (day: string) => new Date(`${day}T20:00:00.000Z`);
    const current = { startDate: late('2026-12-05'), endDate: sp('2027-01-05') };
    const previous = { startDate: late('2026-11-05'), endDate: sp('2026-12-05') };

    expect(previousEquivalentDay(current, previous, sp(today))).toEqual({
      from: sp(from),
      to: sp(to),
    });
  });
});

describe('findPreviousBalance', () => {
  it('is null without a stored value in the window', async () => {
    snapshots.findLatestBetween.mockResolvedValue(undefined);

    await expect(findPreviousBalance('u1', sp('2026-12-25'))).resolves.toBeNull();
    expect(periods.getRecentPeriods).toHaveBeenCalledWith('u1', 3);
    expect(snapshots.findLatestBetween).toHaveBeenCalledWith(
      'u1',
      sp('2026-11-22'),
      sp('2026-11-25')
    );
  });

  it.each([
    [
      'on the closing day, when the open one only starts tomorrow',
      [
        range('2026-12-26', '2027-01-05'),
        range('2026-12-05', '2026-12-26'),
        range('2026-11-05', '2026-12-05'),
      ],
      '2026-11-22',
      '2026-11-25',
    ],
    [
      'when the open one starts later today',
      [
        { startDate: new Date('2026-12-25T20:00:00.000Z'), endDate: sp('2027-01-05') },
        range('2026-11-25', '2026-12-25'),
        range('2026-10-25', '2026-11-25'),
      ],
      '2026-11-25',
      '2026-11-25',
    ],
  ])('compares the period that contains today %s', async (_, stored, from, to) => {
    periods.getRecentPeriods.mockResolvedValue(stored);
    snapshots.findLatestBetween.mockResolvedValue(undefined);

    await findPreviousBalance('u1', sp('2026-12-25'));

    expect(snapshots.findLatestBetween).toHaveBeenCalledWith('u1', sp(from), sp(to));
  });

  it.each([
    ['no period contains today', [range('2026-12-26', '2027-01-05')]],
    ['there is no period before it', [range('2026-12-05', '2027-01-05')]],
  ])('is null without reading the snapshots when %s', async (_, stored) => {
    periods.getRecentPeriods.mockResolvedValue(stored);
    const log = jest.spyOn(logger, 'error').mockImplementation(() => undefined);

    await expect(findPreviousBalance('u1', sp('2026-12-25'))).resolves.toBeNull();
    expect(snapshots.findLatestBetween).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
    log.mockRestore();
  });

  it('returns the stored day, value and confidence', async () => {
    snapshots.findLatestBetween.mockResolvedValue({
      day: sp('2026-11-24'),
      total: 105000,
      confidence: 'medium',
    } as never);

    await expect(findPreviousBalance('u1', sp('2026-12-25'))).resolves.toEqual({
      date: '2026-11-24T03:00:00.000Z',
      total: 105000,
      confidence: 'medium',
    });
  });

  it.each([
    ['the snapshot read', () => snapshots.findLatestBetween],
    ['the period read', () => periods.getRecentPeriods],
  ])('is null and logs when %s fails', async (_, read) => {
    const error = new Error('db down');
    read().mockRejectedValue(error);
    const log = jest.spyOn(logger, 'error').mockImplementation(() => undefined);

    await expect(findPreviousBalance('u1', sp('2026-12-25'))).resolves.toBeNull();
    expect(log).toHaveBeenCalledWith(expect.stringContaining('u1'), error);
    log.mockRestore();
  });
});
