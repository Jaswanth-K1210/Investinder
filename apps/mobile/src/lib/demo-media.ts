import type { ImageSourcePropType } from 'react-native';
import type { VideoSource } from 'expo-video';
/* eslint-disable @typescript-eslint/no-require-imports -- Metro bundles assets through require */
const clips: VideoSource[] = [
  require('../../assets/demo/clip-0.mp4'),
  require('../../assets/demo/clip-1.mp4'),
  require('../../assets/demo/clip-2.mp4'),
  require('../../assets/demo/clip-3.mp4'),
  require('../../assets/demo/clip-4.mp4'),
  require('../../assets/demo/clip-5.mp4'),
];
const photos: ImageSourcePropType[] = [
  require('../../assets/demo/photo-0.jpg'),
  require('../../assets/demo/photo-1.jpg'),
  require('../../assets/demo/photo-2.jpg'),
];
/* eslint-enable @typescript-eslint/no-require-imports */

const indexOf = (url: string): number => Number(url.split('/').pop());

/** Mock media lives in the app bundle. Real media is a normal address. */
export function videoSource(url: string | null): VideoSource {
  if (!url) return null;
  return url.startsWith('mock:') ? (clips[indexOf(url)] ?? null) : { uri: url };
}
export function imageSource(url: string | null): ImageSourcePropType | null {
  if (!url) return null;
  return url.startsWith('mock:') ? (photos[indexOf(url)] ?? null) : { uri: url };
}
