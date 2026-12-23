import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { BadRequestError, ForbiddenError } from '@core/errors';
import { errorHandler } from '@core/middlewares/error-handler';
import type { ErrorWithCode } from '@core/middlewares/error-handler.types';

jest.mock('@core/lib/logger');

const buildRes = () => {
  const res = { status: jest.fn(), json: jest.fn() };
  res.status.mockReturnValue(res);
  res.json.mockReturnValue(res);
  return res;
};

const handle = (error: Error) => {
  const res = buildRes();
  errorHandler(
    error as ErrorWithCode,
    { url: '/test', method: 'GET' } as Request,
    res as unknown as Response,
    jest.fn() as NextFunction
  );
  return res;
};

const buildError = (props: Partial<ErrorWithCode>, message = 'boom'): ErrorWithCode =>
  Object.assign(new Error(message), props);

describe('errorHandler', () => {
  describe('errors with a status code', () => {
    it('maps an HttpError subclass to its status and message', () => {
      const res = handle(new ForbiddenError('Cadastro fechado no momento.'));

      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.json).toHaveBeenCalledWith({
        success: false,
        error: 'Cadastro fechado no momento.',
      });
    });

    it('forwards the details of the error to the response', () => {
      const res = handle(new BadRequestError('Dados ruins', { field: 'email' }));

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({
        success: false,
        error: 'Dados ruins',
        details: { field: 'email' },
      });
    });

    it('accepts the status property used by libraries such as body-parser', () => {
      const res = handle(buildError({ status: 413 }, 'request entity too large'));

      expect(res.status).toHaveBeenCalledWith(413);
    });

    it('wins over a database code when both are present', () => {
      const res = handle(buildError({ statusCode: 418, code: '23505' }));

      expect(res.status).toHaveBeenCalledWith(418);
    });
  });

  describe('zod validation errors', () => {
    const schema = z.object({
      email: z.string().email(),
      address: z.object({ zip: z.string().min(8) }),
    });

    it('answers 400 with one detail per invalid field', () => {
      const parsed = schema.safeParse({ email: 'nope', address: { zip: '1' } });
      if (parsed.success) throw new Error('schema should reject the input');

      const res = handle(parsed.error);

      expect(res.status).toHaveBeenCalledWith(400);
      const body = res.json.mock.calls[0][0];
      expect(body.error).toBe('Dados de validação inválidos');
      expect(body.details.map((d: { field: string }) => d.field)).toEqual(['email', 'address.zip']);
    });

    it('answers 404 when the id route param is not a valid uuid', () => {
      const parsed = z.object({ id: z.string().uuid() }).safeParse({ id: 'not-a-uuid' });
      if (parsed.success) throw new Error('schema should reject the input');

      const res = handle(parsed.error);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({ success: false, error: 'Recurso não encontrado' });
    });

    it('keeps 400 when a uuid that is not the id param is invalid', () => {
      const parsed = z.object({ categoryId: z.string().uuid() }).safeParse({ categoryId: 'x' });
      if (parsed.success) throw new Error('schema should reject the input');

      const res = handle(parsed.error);

      expect(res.status).toHaveBeenCalledWith(400);
    });
  });

  describe('database constraint errors', () => {
    it.each([
      ['23503', 400, 'Referência inválida - verifique se a categoria existe'],
      ['23505', 409, 'Dados duplicados'],
      ['23514', 400, 'Dados inválidos'],
      ['23P01', 409, 'Conflito com dados existentes'],
    ])('maps postgres code %s to status %i', (code, status, message) => {
      const res = handle(buildError({ code }));

      expect(res.status).toHaveBeenCalledWith(status);
      expect(res.json).toHaveBeenCalledWith({ success: false, error: message });
    });

    it('reads the postgres code from cause, where Drizzle wraps it', () => {
      const res = handle(buildError({ cause: { code: '23505' } }, 'Failed query'));

      expect(res.status).toHaveBeenCalledWith(409);
      expect(res.json).toHaveBeenCalledWith({ success: false, error: 'Dados duplicados' });
    });
  });

  describe('jwt errors', () => {
    it.each([
      ['JsonWebTokenError', 'Token inválido'],
      ['TokenExpiredError', 'Token expirado'],
    ])('maps %s to 401', (name, message) => {
      const res = handle(buildError({ name }));

      expect(res.status).toHaveBeenCalledWith(401);
      expect(res.json).toHaveBeenCalledWith({ success: false, error: message });
    });
  });

  describe('unexpected errors', () => {
    it('answers a generic 500 without leaking the original message', () => {
      const res = handle(buildError({}, 'connection string postgres://secret'));

      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({
        success: false,
        error: 'Erro interno do servidor',
      });
    });

    it('does not treat an unknown postgres code as a client error', () => {
      const res = handle(buildError({ code: '57014' }));

      expect(res.status).toHaveBeenCalledWith(500);
    });
  });
});
