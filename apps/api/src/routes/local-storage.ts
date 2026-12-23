import { createReadStream } from 'node:fs';
import { extname } from 'node:path';
import type { Readable } from 'node:stream';
import { PART_SIZE, type LocalStorage } from '@investinder/server';
import type { FastifyInstance } from 'fastify';
import { HttpError } from '../errors';

const TYPES: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.m3u8': 'application/vnd.apple.mpegurl',
  '.ts': 'video/mp2t',
};

/** What S3 and CloudFront do in production. The signed address is the permission. */
export const localStorageRoutes = (storage: LocalStorage) =>
  async function routes(app: FastifyInstance): Promise<void> {
    app.removeAllContentTypeParsers();
    app.addContentTypeParser('*', (_request, body, done) => done(null, body));

    app.put<{ Querystring: { ticket?: string } }>(
      '/local-storage/upload',
      { config: { access: 'public', rateLimit: false }, bodyLimit: PART_SIZE },
      async (request, reply) => {
        const stored = await storage.receive(request.query.ticket ?? '', request.body as Readable);
        if (!stored) throw new HttpError(403, 'upload_refused');
        return reply.code(200).send();
      },
    );
    app.get<{ Params: { '*': string } }>(
      '/local-storage/*',
      { config: { access: 'public', rateLimit: false }, compress: false },
      async (request, reply) => {
        const path = await storage.publicFile(request.params['*']);
        if (!path) throw new HttpError(404, 'not_found');
        return reply
          .header('cross-origin-resource-policy', 'cross-origin')
          .type(TYPES[extname(path)] ?? 'application/octet-stream')
          .send(createReadStream(path));
      },
    );
  };
