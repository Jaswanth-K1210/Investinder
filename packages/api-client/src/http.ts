import { healthSchema, type Health } from '@investinder/contracts';
import { ApiError } from './error';

export interface HttpClientOptions {
  baseUrl: string;
  fetch?: typeof fetch;
}

/** The real client. It grows into the full ApiClient from Phase 2, one group at a time. */
export function createHttpClient({ baseUrl, fetch: send = fetch }: HttpClientOptions): {
  health(): Promise<Health>;
} {
  const base = baseUrl.replace(/\/+$/, '');
  return {
    async health() {
      const response = await send(`${base}/health`).catch(() => {
        throw new ApiError('offline');
      });
      if (!response.ok) throw new ApiError('server', `status_${response.status}`);
      return healthSchema.parse(await response.json());
    },
  };
}
