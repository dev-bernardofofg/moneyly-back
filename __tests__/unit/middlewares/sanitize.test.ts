import type { NextFunction, Request, Response } from 'express';
import { sanitizeData, sanitizeSensitiveFields } from '@core/middlewares/sanitize';

const run = (
  middleware: typeof sanitizeData,
  req: { body?: unknown; query?: unknown; params?: unknown }
) => {
  const next = jest.fn();
  middleware(req as Request, {} as Response, next as NextFunction);
  return next;
};

describe('sanitizeData', () => {
  it('trims strings and strips angle brackets from the body', () => {
    const req = { body: { name: '  <b>Ana</b>  ' } };

    run(sanitizeData, req);

    expect(req.body).toEqual({ name: 'bAna/b' });
  });

  it('removes javascript: urls regardless of case', () => {
    const req = { body: { link: 'JaVaScRiPt:alert(1)' } };

    run(sanitizeData, req);

    expect(req.body.link).toBe('alert(1)');
  });

  it('removes inline event handler assignments', () => {
    const req = { body: { html: 'img onerror=steal() src=x' } };

    run(sanitizeData, req);

    expect(req.body.html).not.toMatch(/onerror=/);
  });

  it('leaves no script tag behind', () => {
    const req = { body: { note: '<script>alert(1)</script>ok' } };

    run(sanitizeData, req);

    expect(req.body.note).not.toMatch(/[<>]/);
  });

  it('sanitizes nested objects and arrays', () => {
    const req = {
      body: { items: [{ label: '<i>a</i>' }, '  b  '], deep: { deeper: { value: '<x>' } } },
    };

    run(sanitizeData, req);

    expect(req.body).toEqual({
      items: [{ label: 'ia/i' }, 'b'],
      deep: { deeper: { value: 'x' } },
    });
  });

  it('keeps numbers, booleans and null untouched', () => {
    const req = { body: { amount: 10.5, paid: false, note: null } };

    run(sanitizeData, req);

    expect(req.body).toEqual({ amount: 10.5, paid: false, note: null });
  });

  it('sanitizes query and route params as well', () => {
    const req = { body: {}, query: { search: '<b>x</b>' }, params: { id: ' <1> ' } };

    run(sanitizeData, req);

    expect(req.query).toEqual({ search: 'bx/b' });
    expect(req.params).toEqual({ id: '1' });
  });

  it('calls next even when the request has no body', () => {
    const next = run(sanitizeData, { body: undefined, query: {}, params: {} });

    expect(next).toHaveBeenCalledTimes(1);
  });
});

describe('sanitizeSensitiveFields', () => {
  it('redacts password, token and authorization in the body', () => {
    const req = { body: { password: 'abc', token: 'def', authorization: 'ghi', name: 'Ana' } };

    run(sanitizeSensitiveFields, req);

    expect(req.body).toEqual({
      password: '[REDACTED]',
      token: '[REDACTED]',
      authorization: '[REDACTED]',
      name: 'Ana',
    });
  });

  it('does not add sensitive keys that were not sent', () => {
    const req = { body: { name: 'Ana' } };

    run(sanitizeSensitiveFields, req);

    expect(req.body).toEqual({ name: 'Ana' });
  });

  it('calls next when there is no body', () => {
    const next = run(sanitizeSensitiveFields, {});

    expect(next).toHaveBeenCalledTimes(1);
  });
});
