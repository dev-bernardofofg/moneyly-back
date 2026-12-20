export interface ErrorWithCode extends Error {
  code?: string;
  cause?: { code?: string };
  statusCode?: number;
  status?: number;
  details?: unknown;
}
