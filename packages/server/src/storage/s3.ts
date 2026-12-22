import { createReadStream, createWriteStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import type { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CreateMultipartUploadCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  ListPartsCommand,
  PutObjectCommand,
  S3Client,
  UploadPartCommand,
  type Part,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import {
  assertKey,
  PUBLIC_PREFIX,
  UPLOAD_URL_SECONDS,
  type Storage,
  type UploadRef,
} from './types';

export interface S3Options {
  region: string;
  bucket: string;
  /** The CloudFront address. CloudFront may read only the public prefix: see infra. */
  publicBaseUrl: string;
  /** For local S3 servers. Leave out for AWS. */
  endpoint?: string;
  credentials?: { accessKeyId: string; secretAccessKey: string };
}

const isMissing = (error: unknown): boolean =>
  ['NoSuchUpload', 'NotFound', 'NoSuchKey'].includes((error as { name?: string }).name ?? '');

/** Keys come from the server's own role on AWS. */
export function createS3Storage(options: S3Options): Storage {
  const { bucket: Bucket } = options;
  const client = new S3Client({
    region: options.region,
    // A checksum the phone does not send would make the signed address fail.
    requestChecksumCalculation: 'WHEN_REQUIRED',
    ...(options.endpoint ? { endpoint: options.endpoint, forcePathStyle: true } : {}),
    ...(options.credentials ? { credentials: options.credentials } : {}),
  });

  async function listParts({ key, uploadId }: UploadRef): Promise<Part[]> {
    const parts: Part[] = [];
    let marker: string | undefined;
    do {
      const page = await client.send(
        new ListPartsCommand({ Bucket, Key: key, UploadId: uploadId, PartNumberMarker: marker }),
      );
      parts.push(...(page.Parts ?? []));
      marker = page.IsTruncated ? page.NextPartNumberMarker : undefined;
    } while (marker);
    return parts;
  }

  return {
    async startUpload(key, contentType) {
      assertKey(key);
      const { UploadId } = await client.send(
        new CreateMultipartUploadCommand({ Bucket, Key: key, ContentType: contentType }),
      );
      return UploadId!;
    },
    partUrl: ({ key, uploadId }, part, bytes) =>
      getSignedUrl(
        client,
        new UploadPartCommand({
          Bucket,
          Key: key,
          UploadId: uploadId,
          PartNumber: part,
          ContentLength: bytes,
        }),
        // Signing the length means S3 refuses a larger part.
        { expiresIn: UPLOAD_URL_SECONDS, signableHeaders: new Set(['content-length', 'host']) },
      ),
    uploadedParts: async (upload) =>
      (
        await listParts(upload).catch((error: unknown) => {
          if (isMissing(error)) return [];
          throw error;
        })
      ).map((part) => ({ part: part.PartNumber!, bytes: part.Size! })),
    async finishUpload(upload) {
      try {
        const parts = await listParts(upload);
        await client.send(
          new CompleteMultipartUploadCommand({
            Bucket,
            Key: upload.key,
            UploadId: upload.uploadId,
            MultipartUpload: {
              Parts: parts.map(({ PartNumber, ETag }) => ({ PartNumber, ETag })),
            },
          }),
        );
      } catch (error) {
        if (!isMissing(error)) throw error;
        // Already joined by an earlier call. If the file is not there either, this throws.
        await client.send(new HeadObjectCommand({ Bucket, Key: upload.key }));
      }
    },
    async cancelUpload({ key, uploadId }) {
      await client
        .send(new AbortMultipartUploadCommand({ Bucket, Key: key, UploadId: uploadId }))
        .catch((error: unknown) => {
          if (!isMissing(error)) throw error;
        });
    },
    async download(key, path) {
      const { Body } = await client.send(new GetObjectCommand({ Bucket, Key: key }));
      await pipeline(Body as Readable, createWriteStream(path));
    },
    async put(key, path, contentType) {
      assertKey(key);
      await client.send(
        new PutObjectCommand({
          Bucket,
          Key: key,
          Body: createReadStream(path),
          ContentLength: (await stat(path)).size,
          ContentType: contentType,
          // Addresses are never reused, so phones and CloudFront can keep files for good.
          CacheControl: 'public, max-age=31536000, immutable',
        }),
      );
    },
    async deleteAll(prefix) {
      assertKey(prefix);
      for (;;) {
        const { Contents = [] } = await client.send(
          new ListObjectsV2Command({ Bucket, Prefix: prefix }),
        );
        if (Contents.length === 0) return;
        await client.send(
          new DeleteObjectsCommand({
            Bucket,
            Delete: { Objects: Contents.map(({ Key }) => ({ Key: Key! })), Quiet: true },
          }),
        );
      }
    },
    publicUrl(key) {
      if (!key.startsWith(PUBLIC_PREFIX)) throw new Error('This file is private');
      return `${options.publicBaseUrl}/${key}`;
    },
  };
}
