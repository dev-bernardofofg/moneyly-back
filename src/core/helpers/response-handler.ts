import { Response } from 'express';
import { CSV_BOM } from './csv.constants';
import { formatIsoDateSaoPaulo } from './dates';
import {
  ErrorResponse,
  PaginatedInput,
  PaginatedResponse,
  SuccessResponse,
} from './response-handler.types';

export class ResponseHandler {
  static success<T>(
    res: Response,
    data: T,
    message?: string,
    statusCode = 200
  ): Response<SuccessResponse<T>> {
    const response: SuccessResponse<T> = { data };
    if (message) response.message = message;

    return res.status(statusCode).json(response);
  }

  static error(
    res: Response,
    error: string,
    details?: unknown,
    statusCode = 400
  ): Response<ErrorResponse> {
    const response: ErrorResponse = { success: false, error };
    if (details) response.details = details;

    return res.status(statusCode).json(response);
  }

  static csv(res: Response, baseName: string, csv: string): Response {
    const filename = `${baseName}-${formatIsoDateSaoPaulo(new Date())}.csv`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return res.send(CSV_BOM + csv);
  }

  static created<T>(res: Response, data: T, message?: string): Response {
    return this.success(res, data, message, 201);
  }

  static notFound(res: Response, message = 'Recurso não encontrado'): Response {
    return this.error(res, message, undefined, 404);
  }

  static unauthorized(res: Response, message = 'Não autorizado'): Response {
    return this.error(res, message, undefined, 401);
  }

  static forbidden(res: Response, message = 'Acesso negado'): Response {
    return this.error(res, message, undefined, 403);
  }

  static badRequest(res: Response, message = 'Requisição inválida'): Response {
    return this.error(res, message, undefined, 400);
  }

  static serverError(res: Response, message = 'Erro interno do servidor'): Response {
    return this.error(res, message, undefined, 500);
  }

  static paginated<T>(
    res: Response,
    data: T[],
    pagination: PaginatedInput,
    message?: string,
    extra?: Record<string, unknown>
  ): Response<PaginatedResponse<T>> {
    let hasNext = pagination.page < pagination.totalPages;
    if (pagination.hasNext != null) hasNext = pagination.hasNext;
    let hasPrev = pagination.page > 1;
    if (pagination.hasPrev != null) hasPrev = pagination.hasPrev;

    const response: PaginatedResponse<T> & Record<string, unknown> = {
      success: true,
      data,
      pagination: {
        page: pagination.page,
        limit: pagination.limit,
        total: pagination.total,
        totalPages: pagination.totalPages,
        hasNext,
        hasPrev,
      },
    };
    if (extra) Object.assign(response, extra);
    if (message) response.message = message;

    return res.status(200).json(response);
  }
}
