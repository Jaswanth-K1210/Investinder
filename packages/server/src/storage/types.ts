/** Files that anyone may watch live under this prefix. Everything else is private. */
export const PUBLIC_PREFIX = 'media/';
/** S3 needs at least 5 MB for every part but the last. */
export const PART_SIZE = 8 * 1024 * 1024;
export const UPLOAD_URL_SECONDS = 3600;

export const partCount = (bytes: number): number => Math.max(1, Math.ceil(bytes / PART_SIZE));
export const partBytes = (bytes: number, part: number): number =>
  Math.min(PART_SIZE, bytes - (part - 1) * PART_SIZE);

/** Everything that keeps files depends on this, never on S3. */
export interface Storage {
  startUpload(key: string, contentType: string): Promise<string>;
  /** An address the phone can PUT one part to, of exactly `bytes` bytes, for an hour. */
  partUrl(upload: UploadRef, part: number, bytes: number): Promise<string>;
  uploadedParts(upload: UploadRef): Promise<{ part: number; bytes: number }[]>;
  /** Joins the parts. Calling it again after it worked does nothing. */
  finishUpload(upload: UploadRef): Promise<void>;
  cancelUpload(upload: UploadRef): Promise<void>;
  /** Copies a stored file to this computer. */
  download(key: string, path: string): Promise<void>;
  put(key: string, path: string, contentType: string): Promise<void>;
  /** Deletes every file whose key starts with this. */
  deleteAll(prefix: string): Promise<void>;
  /** For files under PUBLIC_PREFIX only. */
  publicUrl(key: string): string;
}
export interface UploadRef {
  key: string;
  uploadId: string;
}

/** Keys are made by the server, but a mistake here could reach other files, so check anyway. */
export function assertKey(key: string): void {
  if (!/^[\w-]+(\/[\w.-]+)+\/?$/.test(key) || key.includes('..'))
    throw new Error('Invalid storage key');
}
