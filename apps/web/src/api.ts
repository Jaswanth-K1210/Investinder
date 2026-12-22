import {
  createMemoryTokenStore,
  createRealClient,
  createTransport,
  type ApiClient,
} from '@investinder/api-client';

/** The API as a guest sees it, for pages rendered on the server. It never holds anyone's session. */
export const guestApi = (): ApiClient =>
  createRealClient(
    createTransport({
      baseUrl: process.env.API_URL ?? 'http://localhost:4000',
      tokens: createMemoryTokenStore(),
    }),
  );
