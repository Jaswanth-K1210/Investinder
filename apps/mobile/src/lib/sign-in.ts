import type { ApiClient } from '@investinder/api-client';
import type { Account } from '@investinder/contracts';
import * as AppleAuthentication from 'expo-apple-authentication';
import { AuthRequest, exchangeCodeAsync, makeRedirectUri, ResponseType } from 'expo-auth-session';
import * as Crypto from 'expo-crypto';
import { Platform } from 'react-native';

const googleClientId = Platform.select({
  ios: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
  android: process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID,
  default: undefined,
});
const linkedinClientId = process.env.EXPO_PUBLIC_LINKEDIN_CLIENT_ID;

/** Buttons appear only for methods that are set up in this build. Email always works. */
export const available = {
  google: Boolean(googleClientId),
  linkedin: Boolean(linkedinClientId),
  apple: Platform.OS === 'ios',
};

const google = {
  authorizationEndpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
  tokenEndpoint: 'https://oauth2.googleapis.com/token',
};

/** Each function returns null when the person closes the sign-in window. */
export async function signInWithGoogle(api: ApiClient): Promise<Account | null> {
  const nonce = Crypto.randomUUID();
  // Google expects the client id backwards as the address that returns to the app.
  const redirectUri = `${googleClientId!.split('.').reverse().join('.')}:/oauth2redirect`;
  const request = new AuthRequest({
    clientId: googleClientId!,
    redirectUri,
    scopes: ['openid', 'email', 'profile'],
    responseType: ResponseType.Code,
    usePKCE: true,
    extraParams: { nonce },
  });
  const result = await request.promptAsync(google);
  if (result.type !== 'success') return null;
  const tokens = await exchangeCodeAsync(
    {
      clientId: googleClientId!,
      code: result.params.code!,
      redirectUri,
      extraParams: { code_verifier: request.codeVerifier! },
    },
    google,
  );
  return api.auth.withIdToken('google', { idToken: tokens.idToken!, nonce });
}

export async function signInWithApple(api: ApiClient): Promise<Account | null> {
  const nonce = Crypto.randomUUID();
  try {
    const { FULL_NAME, EMAIL } = AppleAuthentication.AppleAuthenticationScope;
    const credential = await AppleAuthentication.signInAsync({
      nonce,
      requestedScopes: [FULL_NAME, EMAIL],
    });
    const name = [credential.fullName?.givenName, credential.fullName?.familyName]
      .filter(Boolean)
      .join(' ');
    return await api.auth.withIdToken('apple', {
      idToken: credential.identityToken!,
      nonce,
      ...(name ? { name } : {}),
    });
  } catch (error) {
    if ((error as { code?: string }).code === 'ERR_REQUEST_CANCELED') return null;
    throw error;
  }
}

export async function signInWithLinkedIn(api: ApiClient): Promise<Account | null> {
  const redirectUri =
    process.env.EXPO_PUBLIC_LINKEDIN_REDIRECT_URI ??
    makeRedirectUri({ scheme: 'investinder', path: 'auth' });
  const request = new AuthRequest({
    clientId: linkedinClientId!,
    redirectUri,
    scopes: ['openid', 'email', 'profile'],
    responseType: ResponseType.Code,
    usePKCE: false,
  });
  const result = await request.promptAsync({
    authorizationEndpoint: 'https://www.linkedin.com/oauth/v2/authorization',
  });
  if (result.type !== 'success') return null;
  return api.auth.withLinkedIn({ code: result.params.code!, redirectUri });
}
