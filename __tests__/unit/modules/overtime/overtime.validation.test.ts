import { overtimeRepository } from '@modules/overtime/repositories/overtime.repository';
import { calcHours } from '@modules/overtime/helpers/calc-hours';
import {
  validateNoOverlap,
  validateTimeRange,
} from '@modules/overtime/validations/overtime.validation';

jest.mock('@modules/overtime/repositories/overtime.repository');

const mockedRepo = overtimeRepository as jest.Mocked<typeof overtimeRepository>;

const START = new Date('2026-03-10T18:00:00.000Z');
const at = (hours: number) => new Date(START.getTime() + hours * 3600000);

describe('calcHours', () => {
  it('rounds to two decimals like the stored column', () => {
    expect(calcHours(START, at(4 / 3))).toBe(1.33);
  });

  it('keeps whole and half hours exact', () => {
    expect(calcHours(START, at(2))).toBe(2);
    expect(calcHours(START, at(2.5))).toBe(2.5);
  });
});

describe('validateTimeRange', () => {
  beforeEach(() => jest.useFakeTimers({ now: new Date('2026-12-23T12:00:00Z') }));
  afterEach(() => jest.useRealTimers());

  it('accepts a shift of exactly 24 hours', () => {
    expect(() => validateTimeRange(START, at(24))).not.toThrow();
  });

  it('rejects a shift longer than 24 hours', () => {
    expect(() => validateTimeRange(START, at(24.5))).toThrow('24 horas');
  });

  it('rejects an end typed in the wrong year', () => {
    expect(() => validateTimeRange(START, new Date('2027-03-10T20:00:00.000Z'))).toThrow(
      '24 horas'
    );
  });

  it('keeps rejecting an end before the start', () => {
    expect(() => validateTimeRange(at(2), START)).toThrow('posterior');
  });
});

describe('validateNoOverlap', () => {
  beforeEach(() => jest.clearAllMocks());

  it('passes when nothing overlaps', async () => {
    mockedRepo.findOverlapping.mockResolvedValue(null);

    await expect(validateNoOverlap('u', 'c', START, at(2))).resolves.toBeUndefined();
    expect(mockedRepo.findOverlapping).toHaveBeenCalledWith('u', 'c', START, at(2), undefined);
  });

  it('answers 409 when another record overlaps', async () => {
    mockedRepo.findOverlapping.mockResolvedValue({ id: 'other' } as never);

    await expect(validateNoOverlap('u', 'c', START, at(2))).rejects.toMatchObject({ status: 409 });
  });

  it('forwards the record to ignore', async () => {
    mockedRepo.findOverlapping.mockResolvedValue(null);

    await validateNoOverlap('u', 'c', START, at(2), 'self');

    expect(mockedRepo.findOverlapping).toHaveBeenCalledWith('u', 'c', START, at(2), 'self');
  });
});
