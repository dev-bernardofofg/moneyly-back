import { DrizzleQueryError } from 'drizzle-orm';
import { logger } from '@core/lib/logger';

const buildQueryError = () =>
  new DrizzleQueryError(
    'insert into "transactions" ("title", "user_id") values ($1, $2)',
    ['Pix para Maria Souza', 'user-secret-id'],
    Object.assign(new Error('null value in column "title"'), { code: '23502' })
  );

const printedText = (spy: jest.SpyInstance) =>
  spy.mock.calls.map((call) => String(call[0])).join('\n');

describe('logger and failed database queries', () => {
  let errorSpy: jest.SpyInstance;
  let warnSpy: jest.SpyInstance;

  beforeEach(() => {
    errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('does not print the query text nor its parameters', () => {
    logger.error('Error Handler', buildQueryError());

    const output = printedText(errorSpy);
    expect(output).not.toContain('Pix para Maria Souza');
    expect(output).not.toContain('user-secret-id');
    expect(output).not.toContain('insert into');
  });

  it('keeps the error name and the postgres code so the failure can be diagnosed', () => {
    logger.error('Error Handler', buildQueryError());

    const output = printedText(errorSpy);
    expect(output).toContain('DrizzleQueryError');
    expect(output).toContain('23502');
  });

  it('does not print the query when the error travels inside the metadata', () => {
    logger.warn('failed silently', { error: buildQueryError() });

    const output = printedText(warnSpy);
    expect(output).not.toContain('Pix para Maria Souza');
    expect(output).not.toContain('user-secret-id');
    expect(output).toContain('23502');
  });

  it('still prints the message of an ordinary error', () => {
    logger.error('Something failed', new Error('plain failure'));

    expect(printedText(errorSpy)).toContain('plain failure');
  });
});
