import { createHttpClient } from '@investinder/api-client';

/** On a phone, set EXPO_PUBLIC_API_URL to the computer's network address, not localhost. */
export const apiUrl = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:4000';
export const api = createHttpClient({ baseUrl: apiUrl });
