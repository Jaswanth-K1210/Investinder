import { createMemoryTokenStore, type TokenStore } from '@investinder/api-client';

/** The browser build is for development. It keeps tokens in memory, so scripts cannot find them later. */
export const createSecureTokenStore = (): TokenStore => createMemoryTokenStore();
