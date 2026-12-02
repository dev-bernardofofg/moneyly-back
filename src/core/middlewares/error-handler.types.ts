export interface ErrorWithCode extends Error {
  code?: string;
  statusCode?: number;
  status?: number;
  details?: unknown;
}
