export interface LogMetadata {
  [key: string]: unknown;
}

export interface ISafeLoggedError {
  name: string;
  message: string;
  code?: string;
}
