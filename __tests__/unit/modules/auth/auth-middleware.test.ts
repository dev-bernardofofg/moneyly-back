import type { NextFunction, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '@core/config/env';
import { generateAccessToken } from '@core/helpers/token';
import { UnauthorizedError } from '@core/errors';
import { authenticateUser } from '@modules/auth/middlewares/auth';
import type { AuthenticatedRequest } from '@modules/auth/auth.types';
import { userRepository } from '@modules/user/repositories/user.repository';

jest.mock('@modules/user/repositories/user.repository');

const buildRes = () => {
  const res = { status: jest.fn(), json: jest.fn() };
  res.status.mockReturnValue(res);
  res.json.mockReturnValue(res);
  return res;
};

const run = async (authorization?: string) => {
  const req = { headers: { authorization } } as AuthenticatedRequest;
  const res = buildRes();
  const next = jest.fn();
  await authenticateUser(req, res as unknown as Response, next as NextFunction);
  return { req, res, next };
};

describe('authenticateUser', () => {
  const user = { id: 'user-1', email: 'ana@example.com', name: 'Ana' };

  beforeEach(() => {
    jest.clearAllMocks();
    (userRepository.findById as jest.Mock).mockResolvedValue(user);
  });

  it('attaches the user and continues with a valid access token', async () => {
    const { req, res, next } = await run(`Bearer ${generateAccessToken('user-1')}`);

    expect(req.user).toEqual(user);
    expect(next).toHaveBeenCalledWith();
    expect(res.status).not.toHaveBeenCalled();
  });

  it('answers 401 when the authorization header is missing', async () => {
    const { res, next } = await run(undefined);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({ success: false, error: 'Token não fornecido' });
    expect(next).not.toHaveBeenCalled();
  });

  it('answers 401 when the header has no token after the scheme', async () => {
    const { res, next } = await run('Bearer');

    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  it('answers 401 for a malformed token', async () => {
    const { req, res, next } = await run('Bearer not-a-jwt');

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({ success: false, error: 'Token inválido' });
    expect(req.user).toBeUndefined();
    expect(next).not.toHaveBeenCalled();
  });

  it('answers 401 for a token signed with another secret', async () => {
    const forged = jwt.sign({ userId: 'user-1' }, 'another-secret');

    const { res, next } = await run(`Bearer ${forged}`);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({ success: false, error: 'Token inválido' });
    expect(next).not.toHaveBeenCalled();
  });

  it('tells the client to use the refresh token when the access token expired', async () => {
    const expired = jwt.sign({ userId: 'user-1' }, env.JWT_SECRET, { expiresIn: -10 });

    const { res, next } = await run(`Bearer ${expired}`);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({
      success: false,
      error: 'Token expirado. Use o refresh token para renovar.',
    });
    expect(next).not.toHaveBeenCalled();
  });

  it('hands over to the error handler when the user no longer exists', async () => {
    (userRepository.findById as jest.Mock).mockResolvedValue(null);

    const { req, res, next } = await run(`Bearer ${generateAccessToken('deleted-user')}`);

    expect(next).toHaveBeenCalledWith(expect.any(UnauthorizedError));
    expect(res.status).not.toHaveBeenCalled();
    expect(req.user).toBeUndefined();
  });

  it('hands over unexpected failures to the error handler', async () => {
    const failure = new Error('db down');
    (userRepository.findById as jest.Mock).mockRejectedValue(failure);

    const { next } = await run(`Bearer ${generateAccessToken('user-1')}`);

    expect(next).toHaveBeenCalledWith(failure);
  });
});
