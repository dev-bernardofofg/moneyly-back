import {
  assertExpectedHost,
  isHostFlag,
  readExpectedHost,
} from '../../../src/scripts/expected-host.util';

const URL_PROD = 'postgresql://user:pass@ep-prod.neon.tech:5432/moneyly';

describe('readExpectedHost', () => {
  it('reads the host from the flag in lower case', () => {
    expect(readExpectedHost(['a@b.com', '--confirm', '--expect-host=EP-Prod.neon.tech'])).toBe(
      'ep-prod.neon.tech'
    );
  });

  it('returns an empty string without the flag', () => {
    expect(readExpectedHost(['a@b.com', '--confirm'])).toBe('');
  });
});

describe('isHostFlag', () => {
  it('recognizes only the host flag', () => {
    expect(isHostFlag('--expect-host=x')).toBe(true);
    expect(isHostFlag('--confirm')).toBe(false);
  });
});

describe('assertExpectedHost', () => {
  it('refuses when no host was declared', () => {
    expect(() => assertExpectedHost(URL_PROD, '')).toThrow('--expect-host=');
  });

  it('refuses when the declared host is not the database host', () => {
    expect(() => assertExpectedHost(URL_PROD, 'localhost')).toThrow('Nada foi alterado');
  });

  it('accepts the hostname', () => {
    expect(() => assertExpectedHost(URL_PROD, 'ep-prod.neon.tech')).not.toThrow();
  });

  it('accepts the host with the port', () => {
    expect(() =>
      assertExpectedHost('postgresql://u:p@localhost:5433/db', 'localhost:5433')
    ).not.toThrow();
  });
});
