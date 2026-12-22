import { PHOTOS_MAX, PHOTO_TYPES, VIDEO_MAX_SECONDS, VIDEO_TYPES } from '@investinder/contracts';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';
import type { PickedFile } from './outbox';

export interface Picked extends PickedFile {
  /** What the phone says. Only used to warn early: the server measures again. */
  seconds: number | null;
}
export type PickResult = { picked: Picked[] } | { problem: string } | null;

/** The picker gives milliseconds on phones, but seconds in a browser. */
const DURATION_UNITS = Platform.OS === 'web' ? 1 : 1000;
const known = [...VIDEO_TYPES, ...PHOTO_TYPES] as const;

function read(result: ImagePicker.ImagePickerResult): PickResult {
  if (result.canceled) return null;
  const picked: Picked[] = [];
  for (const asset of result.assets) {
    const guess = asset.type === 'video' ? 'video/mp4' : 'image/jpeg';
    const contentType = known.find((type) => type === (asset.mimeType ?? guess));
    if (!contentType) return { problem: 'We cannot use this type of file. Please choose another.' };
    picked.push({
      uri: asset.uri,
      contentType,
      seconds: asset.duration ? asset.duration / DURATION_UNITS : null,
    });
  }
  return { picked };
}

export async function recordVideo(): Promise<PickResult> {
  const { granted } = await ImagePicker.requestCameraPermissionsAsync();
  if (!granted)
    return {
      problem: 'Investinder cannot use the camera. You can allow it in your phone settings.',
    };
  return read(
    await ImagePicker.launchCameraAsync({
      mediaTypes: ['videos'],
      videoMaxDuration: VIDEO_MAX_SECONDS,
    }),
  );
}
export const chooseVideo = async (): Promise<PickResult> =>
  read(await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['videos'] }));

/** Photos are saved again as JPEG, because browsers and our server do not all read HEIC. */
export const choosePhotos = async (): Promise<PickResult> =>
  read(
    await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: PHOTOS_MAX,
      quality: 0.9,
    }),
  );
