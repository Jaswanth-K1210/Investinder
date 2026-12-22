/** A refusal the client can act on. `reason` is a stable code, never a sentence or personal data. */
export class HttpError extends Error {
  constructor(
    readonly statusCode: 400 | 401 | 403 | 404 | 409 | 422 | 429 | 503,
    readonly reason: string,
    readonly retryAt: Date | null = null,
  ) {
    super(reason);
    this.name = 'HttpError';
  }
}
