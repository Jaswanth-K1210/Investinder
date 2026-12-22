import type { TokenStore } from '@investinder/api-client';
import { tokensSchema, type Tokens } from '@investinder/contracts';
import * as SecureStore from 'expo-secure-store';

const KEY = 'investinder.session';

/** Tokens live in the phone's keychain or keystore, on this device only. */
export function createSecureTokenStore(): TokenStore {
  let cached: Promise<Tokens | null> | undefined;
  return {
    load() {
      cached ??= SecureStore.getItemAsync(KEY).then(
        (text) => (text ? (tokensSchema.safeParse(JSON.parse(text)).data ?? null) : null),
        () => null,
      );
      return cached;
    },
    async save(tokens) {
      cached = Promise.resolve(tokens);
      if (!tokens) return SecureStore.deleteItemAsync(KEY);
      await SecureStore.setItemAsync(KEY, JSON.stringify(tokens), {
        keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
      });
    },
  };
}
