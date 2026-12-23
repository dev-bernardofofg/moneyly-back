import type { NextFunction, Request, Response } from 'express';
import { sanitizeData } from '@core/middlewares/sanitize';

const run = (req: { body?: unknown; query?: unknown; params?: unknown }) => {
  const next = jest.fn();
  sanitizeData(req as Request, {} as Response, next as NextFunction);
  return next;
};

describe('sanitizeData', () => {
  it('trims strings', () => {
    const req = { body: { name: '  Ana  ' } };

    run(req);

    expect(req.body).toEqual({ name: 'Ana' });
  });

  it('removes html tags and keeps their text', () => {
    const req = { body: { name: '<b>Ana</b>' } };

    run(req);

    expect(req.body).toEqual({ name: 'Ana' });
  });

  it('removes the script tags and keeps the inert text between them', () => {
    const req = { body: { note: '<script>alert(1)</script>ok' } };

    run(req);

    expect(req.body.note).toBe('alert(1)ok');
  });

  it('does not let a nested tag rebuild a script element', () => {
    const req = { body: { note: '<<b>script>alert(1)<</b>/script>' } };

    run(req);

    expect(req.body.note).not.toMatch(/<\/?script/i);
  });

  it('removes a tag that never closes, with its event handlers', () => {
    const req = { body: { note: 'oi <img src=x onerror=steal()' } };

    run(req);

    expect(req.body.note).toBe('oi');
  });

  it('leaves no angle bracket behind when the nesting never settles', () => {
    const req = { body: { note: `${'<'.repeat(50)}${'b>'.repeat(50)}` } };

    run(req);

    expect(req.body.note).not.toMatch(/[<>]/);
  });

  it('removes javascript: urls regardless of case', () => {
    const req = { body: { link: 'JaVaScRiPt:alert(1)' } };

    run(req);

    expect(req.body.link).toBe('alert(1)');
  });

  it.each([
    ['comparison signs', 'Salário > 3000 e < 5000'],
    ['arrows', 'Conta -> Poupança'],
    ['a word that looks like an event handler', 'Pagamento onion=3 sections=2'],
    ['an ampersand entity', 'Tom &amp; Jerry'],
  ])('keeps text with %s untouched', (_label, text) => {
    const req = { body: { description: text } };

    run(req);

    expect(req.body.description).toBe(text);
  });

  it('does not touch the password, spaces and angle brackets included', () => {
    const req = { body: { email: ' ana@example.com ', password: ' on1=<x>javascript: ' } };

    run(req);

    expect(req.body).toEqual({ email: 'ana@example.com', password: ' on1=<x>javascript: ' });
  });

  it('sanitizes nested objects and arrays', () => {
    const req = {
      body: { items: [{ label: '<i>a</i>' }, '  b  '], deep: { deeper: { value: '<x>' } } },
    };

    run(req);

    expect(req.body).toEqual({
      items: [{ label: 'a' }, 'b'],
      deep: { deeper: { value: '' } },
    });
  });

  it('keeps numbers, booleans and null untouched', () => {
    const req = { body: { amount: 10.5, paid: false, note: null } };

    run(req);

    expect(req.body).toEqual({ amount: 10.5, paid: false, note: null });
  });

  it('sanitizes query and route params as well', () => {
    const req = { body: {}, query: { search: '<b>x</b>' }, params: { id: ' <i>1</i> ' } };

    run(req);

    expect(req.query).toEqual({ search: 'x' });
    expect(req.params).toEqual({ id: '1' });
  });

  describe('hostile payloads', () => {
    const SIZE = 200_000;
    const LIMIT_MS = 1500;

    const timeOf = (note: string) => {
      const req = { body: { note } };
      const startedAt = Date.now();
      run(req);
      return Date.now() - startedAt;
    };

    it('stays fast on deeply nested tags', () => {
      expect(timeOf('<'.repeat(SIZE) + 'b>'.repeat(SIZE))).toBeLessThan(LIMIT_MS);
    });

    it('stays fast on nested javascript: schemes', () => {
      expect(timeOf('java' + 'javascript:'.repeat(SIZE / 10))).toBeLessThan(LIMIT_MS);
    });

    it('stays fast on many unclosed script tags', () => {
      expect(timeOf('<script>'.repeat(SIZE / 8))).toBeLessThan(LIMIT_MS);
    });
  });

  it('calls next even when the request has no body', () => {
    const next = run({ body: undefined, query: {}, params: {} });

    expect(next).toHaveBeenCalledTimes(1);
  });
});
