export type ApiErrorCode =
  | 'offline'
  | 'unauthorized'
  | 'forbidden'
  | 'not_found'
  | 'conflict'
  | 'invalid'
  | 'rate_limited'
  | 'server';

/** The only error screens need to handle. `reason` is a stable code from the server. */
export class ApiError extends Error {
  constructor(
    readonly code: ApiErrorCode,
    readonly reason: string = code,
    readonly retryAt: string | null = null,
  ) {
    super(`${code}: ${reason}`);
    this.name = 'ApiError';
  }
}
