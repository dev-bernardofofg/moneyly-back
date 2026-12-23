import { parseAllowedOrigins } from '@core/config/origins.util';

describe('parseAllowedOrigins', () => {
  it('falls back to the local front and API when nothing is configured', () => {
    expect(parseAllowedOrigins(undefined)).toEqual([
      'http://localhost:5000',
      'http://localhost:3000',
    ]);
    expect(parseAllowedOrigins('')).toEqual(['http://localhost:5000', 'http://localhost:3000']);
  });

  it('splits a comma separated list', () => {
    expect(parseAllowedOrigins('https://a.example.com,https://b.example.com')).toEqual([
      'https://a.example.com',
      'https://b.example.com',
    ]);
  });

  it('ignores spaces around each origin', () => {
    expect(parseAllowedOrigins('https://a.example.com , https://b.example.com')).toEqual([
      'https://a.example.com',
      'https://b.example.com',
    ]);
  });

  it('drops empty entries from a trailing comma', () => {
    expect(parseAllowedOrigins('https://a.example.com,')).toEqual(['https://a.example.com']);
  });

  it('drops a trailing slash, which a browser Origin never has', () => {
    expect(parseAllowedOrigins('https://a.example.com/')).toEqual(['https://a.example.com']);
  });

  it('falls back to the defaults when the value has no usable origin', () => {
    expect(parseAllowedOrigins(' , ')).toEqual(['http://localhost:5000', 'http://localhost:3000']);
  });
});
