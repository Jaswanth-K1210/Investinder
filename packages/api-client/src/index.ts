import { healthSchema, type Health } from '@investinder/contracts';

export interface ApiClient {
  health(): Promise<Health>;
}

export interface HttpClientOptions {
  baseUrl: string;
  fetch?: typeof fetch;
}

export function createHttpClient({ baseUrl, fetch: send = fetch }: HttpClientOptions): ApiClient {
  const base = baseUrl.replace(/\/+$/, '');
  return {
    async health() {
      const response = await send(`${base}/health`);
      if (!response.ok) throw new Error(`Request failed with status ${response.status}`);
      return healthSchema.parse(await response.json());
    },
  };
}
