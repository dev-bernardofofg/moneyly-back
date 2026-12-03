import type { Request, RequestHandler } from 'express';
import type { AsyncHandler } from './async-handler.types';

export const asyncHandler =
  <Req extends Request = Request>(handler: AsyncHandler<Req>): RequestHandler =>
  (req, res, next) => {
    Promise.resolve(handler(req as Req, res, next)).catch(next);
  };
