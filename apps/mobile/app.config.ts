import type { ConfigContext, ExpoConfig } from 'expo/config';

/** Google returns to an address made from the client id backwards, so the app must own it. */
const googleSchemes = [
  process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
  process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID,
]
  .filter((id): id is string => Boolean(id))
  .map((id) => id.split('.').reverse().join('.'));

export default ({ config }: ConfigContext): ExpoConfig =>
  ({ ...config, scheme: ['investinder', ...googleSchemes] }) as ExpoConfig;
