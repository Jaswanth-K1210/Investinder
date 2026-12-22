import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { copyFile, mkdir, readdir, rename, rm, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import {
  assertKey,
  PUBLIC_PREFIX,
  UPLOAD_URL_SECONDS,
  type Storage,
  type UploadRef,
} from './types';

interface Ticket {
  key: string;
  uploadId: string;
  part: number;
  bytes: number;
  expires: number;
}

/** S3 replacement on a local folder. The API serves its addresses, in development and tests only. */
export interface LocalStorage extends Storage {
  /** Stores one part sent to an address from partUrl. False if the address or size is wrong. */
  receive(ticket: string, body: Readable): Promise<boolean>;
  /** The path of a public file, or null. */
  publicFile(key: string): Promise<string | null>;
}

export function createLocalStorage(options: {
  folder: string;
  /** Where the API serves this storage, such as http://localhost:4000/local-storage */
  baseUrl: string;
  secret: string;
  now?: () => Date;
}): LocalStorage {
  const now = (): number => (options.now?.() ?? new Date()).getTime();
  const sign = (text: string): Buffer => createHmac('sha256', options.secret).update(text).digest();
  const pathOf = (key: string): string => {
    assertKey(key);
    return join(options.folder, 'files', key);
  };
  const partsOf = ({ uploadId }: UploadRef): string => {
    if (!/^[\w-]+$/.test(uploadId)) throw new Error('Invalid upload id');
    return join(options.folder, 'uploads', uploadId);
  };
  const exists = (path: string) =>
    stat(path).then(
      (info) => info.isFile(),
      () => false,
    );

  const storage: LocalStorage = {
    async startUpload(key) {
      assertKey(key);
      const uploadId = randomUUID();
      await mkdir(partsOf({ key, uploadId }), { recursive: true });
      return uploadId;
    },
    async partUrl({ key, uploadId }, part, bytes) {
      const ticket: Ticket = {
        key,
        uploadId,
        part,
        bytes,
        expires: now() + UPLOAD_URL_SECONDS * 1000,
      };
      const text = Buffer.from(JSON.stringify(ticket)).toString('base64url');
      return `${options.baseUrl}/upload?ticket=${text}.${sign(text).toString('base64url')}`;
    },
    async uploadedParts(upload) {
      const names = await readdir(partsOf(upload)).catch(() => []);
      const parts = names.filter((name) => /^\d+$/.test(name)).map(Number);
      return Promise.all(
        parts
          .sort((a, b) => a - b)
          .map(async (part) => ({
            part,
            bytes: (await stat(join(partsOf(upload), String(part)))).size,
          })),
      );
    },
    async finishUpload(upload) {
      const target = pathOf(upload.key);
      const parts = await storage.uploadedParts(upload);
      if (parts.length === 0) {
        if (await exists(target)) return;
        throw new Error('Nothing was uploaded');
      }
      await mkdir(dirname(target), { recursive: true });
      const partial = `${target}.joining`;
      await rm(partial, { force: true });
      for (const { part } of parts)
        await pipeline(
          createReadStream(join(partsOf(upload), String(part))),
          createWriteStream(partial, { flags: 'a' }),
        );
      await rename(partial, target);
      await rm(partsOf(upload), { recursive: true, force: true });
    },
    async cancelUpload(upload) {
      await rm(partsOf(upload), { recursive: true, force: true });
    },
    async download(key, path) {
      await copyFile(pathOf(key), path);
    },
    async put(key, path) {
      await mkdir(dirname(pathOf(key)), { recursive: true });
      await copyFile(path, pathOf(key));
    },
    async deleteAll(prefix) {
      // Prefixes always end at a folder here, because every post has its own.
      await rm(pathOf(prefix), { recursive: true, force: true });
    },
    publicUrl(key) {
      if (!key.startsWith(PUBLIC_PREFIX)) throw new Error('This file is private');
      return `${options.baseUrl}/${key}`;
    },

    async receive(ticketText, body) {
      const [text = '', signature = ''] = ticketText.split('.');
      const given = Buffer.from(signature, 'base64url');
      const wanted = sign(text);
      if (given.length !== wanted.length || !timingSafeEqual(given, wanted)) return false;
      const ticket = JSON.parse(Buffer.from(text, 'base64url').toString('utf8')) as Ticket;
      if (ticket.expires < now()) return false;
      const target = join(partsOf(ticket), String(ticket.part));
      const partial = `${target}.${randomUUID()}`;
      let received = 0;
      try {
        await pipeline(
          body,
          async function* (chunks: AsyncIterable<Buffer>) {
            for await (const chunk of chunks) {
              received += chunk.length;
              if (received > ticket.bytes) throw new Error('Too large');
              yield chunk;
            }
          },
          createWriteStream(partial),
        );
        if (received !== ticket.bytes) throw new Error('Too small');
        await rename(partial, target);
        return true;
      } catch {
        await rm(partial, { force: true });
        return false;
      }
    },
    async publicFile(key) {
      if (!key.startsWith(PUBLIC_PREFIX)) return null;
      try {
        const path = pathOf(key);
        return (await exists(path)) ? path : null;
      } catch {
        return null;
      }
    },
  };
  return storage;
}
