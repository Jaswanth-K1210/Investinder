import { randomUUID } from 'node:crypto';
import {
  createPostSchema,
  editPostSchema,
  idSchema,
  uploadUrlRequestSchema,
  type Page,
  type Post,
  type PostDraft,
  type UploadState,
} from '@investinder/contracts';
import {
  allFiles,
  markStreak,
  originalPrefix,
  PART_SIZE,
  partBytes,
  partCount,
  processJobId,
  refreshStreak,
  scheduleDeletion,
} from '@investinder/server';
import type { FastifyInstance } from 'fastify';
import type { AccountRecord } from '../accounts';
import { readCursor, writeCursor } from '../cursor';
import { HttpError } from '../errors';
import { postView, withMedia, type PostRow } from '../post-view';
import type { Services } from '../services';
import { parse } from '../validate';

const PAGE_SIZE = 20;
/** Signed addresses given at once: enough to keep a fast phone busy. */
const URLS_AT_ONCE = 8;

export function postRoutes(app: FastifyInstance, services: Services): void {
  const { db, now, storage, queue } = services;

  async function ownPost(account: AccountRecord, id: string): Promise<PostRow> {
    const post = idSchema.safeParse(id).success
      ? await db.post.findUnique({ where: { id }, include: withMedia })
      : null;
    // Someone else's post looks the same as a missing one.
    if (!post || post.status === 'removed' || post.startupId !== account.startup!.id)
      throw new HttpError(404, 'not_found');
    return post;
  }
  async function assertActive(startupId: string): Promise<void> {
    const startup = await db.startup.findUniqueOrThrow({ where: { id: startupId } });
    if (startup.status === 'suspended') throw new HttpError(403, 'suspended');
  }
  const draft = (post: PostRow): PostDraft => ({
    post: postView(post, storage, true),
    mediaIds: post.media.map((asset) => asset.id),
  });

  app.post(
    '/posts',
    { config: { access: 'startup', rateLimit: { max: 30, timeWindow: '1 hour' } } },
    async (request, reply): Promise<PostDraft> => {
      const input = parse(createPostSchema, request.body);
      const startupId = request.account.startup!.id;
      const where = { startupId_clientKey: { startupId, clientKey: input.clientKey } };
      const existing = await db.post.findUnique({ where, include: withMedia });
      if (existing?.status === 'removed') throw new HttpError(404, 'not_found');
      if (existing) return draft(existing);
      await assertActive(startupId);
      if (input.format === 'metrics_card') throw new HttpError(403, 'not_ready');

      const id = randomUUID();
      const media = await Promise.all(
        input.media.map(async ({ contentType, size }, position) => {
          const originalKey = `${originalPrefix(id)}${position}`;
          const uploadId = await storage.startUpload(originalKey, contentType);
          return { position, contentType, sizeBytes: size, originalKey, uploadId };
        }),
      );
      try {
        const post = await db.post.create({
          data: {
            id,
            startupId,
            clientKey: input.clientKey,
            format: input.format,
            caption: input.caption,
            tags: input.tags,
            createdAt: now(),
            media: { create: media },
          },
          include: withMedia,
        });
        reply.code(201);
        return draft(post);
      } catch (error) {
        for (const { originalKey, uploadId } of media)
          await storage.cancelUpload({ key: originalKey, uploadId });
        // Two copies of the same request arrived together. The first one made the post.
        if ((error as { code?: string }).code !== 'P2002') throw error;
        return draft(await db.post.findUniqueOrThrow({ where, include: withMedia }));
      }
    },
  );

  app.post<{ Params: { id: string } }>(
    '/posts/:id/upload-url',
    { config: { access: 'startup' } },
    async (request): Promise<UploadState> => {
      const { mediaId } = parse(uploadUrlRequestSchema, request.body);
      const post = await ownPost(request.account, request.params.id);
      const asset = post.media.find((item) => item.id === mediaId);
      if (!asset) throw new HttpError(404, 'not_found');
      const count = partCount(asset.sizeBytes);
      const all = Array.from({ length: count }, (_, i) => i + 1);
      const state = { mediaId, partSize: PART_SIZE, partCount: count };
      if (asset.uploadedAt || !['draft', 'uploading'].includes(post.status))
        return { ...state, uploaded: all, urls: [] };

      const upload = { key: asset.originalKey!, uploadId: asset.uploadId! };
      const stored = await storage.uploadedParts(upload);
      const uploaded = stored
        .filter(({ part, bytes }) => part <= count && bytes === partBytes(asset.sizeBytes, part))
        .map(({ part }) => part);
      if (post.status === 'draft')
        await db.post.updateMany({
          where: { id: post.id, status: 'draft' },
          data: { status: 'uploading' },
        });
      const missing = all.filter((part) => !uploaded.includes(part)).slice(0, URLS_AT_ONCE);
      const urls = await Promise.all(
        missing.map(async (part) => ({
          part,
          url: await storage.partUrl(upload, part, partBytes(asset.sizeBytes, part)),
        })),
      );
      return { ...state, uploaded, urls };
    },
  );

  /** Joins the uploaded parts of every file. Throws if one is missing. */
  async function finishUploads(post: PostRow): Promise<void> {
    const incomplete = () => new HttpError(409, 'upload_incomplete');
    for (const asset of post.media) {
      if (asset.uploadedAt) continue;
      const upload = { key: asset.originalKey!, uploadId: asset.uploadId! };
      const parts = await storage.uploadedParts(upload);
      if (parts.length > 0) {
        const count = partCount(asset.sizeBytes);
        const whole =
          parts.length === count &&
          parts.every(({ part, bytes }) => bytes === partBytes(asset.sizeBytes, part));
        if (!whole) throw incomplete();
        await storage.finishUpload(upload);
      } else {
        // Either nothing was sent, or an earlier try joined the parts and then lost its answer.
        await storage.finishUpload(upload).catch(() => {
          throw incomplete();
        });
      }
      await db.mediaAsset.update({ where: { id: asset.id }, data: { uploadedAt: now() } });
    }
  }

  app.post<{ Params: { id: string } }>(
    '/posts/:id/publish',
    { config: { access: 'startup' } },
    async (request): Promise<Post> => {
      const post = await ownPost(request.account, request.params.id);
      const again = post.status === 'failed';
      if (again && post.failure !== 'processing') throw new HttpError(409, 'needs_new_file');
      if (again || post.status === 'draft' || post.status === 'uploading') {
        await assertActive(post.startupId);
        if (!again) await finishUploads(post);
        const { count } = await db.post.updateMany({
          where: { id: post.id, status: post.status },
          data: {
            status: 'processing',
            failure: null,
            processTries: { increment: 1 },
            // Trying again keeps the first time: our failure never costs a founder their streak.
            ...(again ? {} : { publishedAt: now() }),
          },
        });
        if (count === 1)
          await queue.enqueue(
            'post.process',
            { postId: post.id },
            { jobId: processJobId(post.id, post.processTries + 1) },
          );
      }
      return postView(await ownPost(request.account, post.id), storage, true);
    },
  );

  app.patch<{ Params: { id: string } }>(
    '/posts/:id',
    { config: { access: 'startup' } },
    async (request): Promise<Post> => {
      const input = parse(editPostSchema, request.body);
      const post = await ownPost(request.account, request.params.id);
      if (post.format === 'text_photo' && input.caption === '')
        throw new HttpError(400, 'invalid:caption');
      const changed =
        input.caption !== post.caption || input.tags.join() !== (post.tags as string[]).join();
      const updated = await db.post.update({
        where: { id: post.id },
        data: { ...input, ...(changed && post.publishedAt ? { editedAt: now() } : {}) },
        include: withMedia,
      });
      return postView(updated, storage, true);
    },
  );

  app.delete<{ Params: { id: string } }>(
    '/posts/:id',
    { config: { access: 'startup' } },
    async (request, reply) => {
      const post = await ownPost(request.account, request.params.id);
      const unfinished = post.status === 'draft' || post.status === 'uploading';
      if (unfinished)
        for (const { originalKey, uploadId } of post.media)
          await storage.cancelUpload({ key: originalKey!, uploadId: uploadId! });
      await db.$transaction(async (tx) => {
        await scheduleDeletion(tx, allFiles(post.id));
        if (unfinished || post.status === 'failed') {
          await tx.post.delete({ where: { id: post.id } });
          return;
        }
        // The row stays, because the streak is counted from it. What it said and showed does not.
        await tx.post.update({
          where: { id: post.id },
          data: { status: 'removed', deletedAt: now(), caption: '', tags: [] },
        });
        await markStreak(tx, post.startupId);
        await tx.mediaAsset.updateMany({
          where: { postId: post.id },
          data: { playbackKey: null, thumbnailKey: null, originalKey: null },
        });
      });
      await queue.enqueue('media.delete', {});
      await refreshStreak(services, post.startupId);
      return reply.code(204).send();
    },
  );

  app.get<{ Params: { slug: string }; Querystring: { cursor?: string } }>(
    '/startups/:slug/posts',
    { config: { access: 'public' } },
    async (request): Promise<Page<Post>> => {
      const startup = await db.startup.findUnique({ where: { slug: request.params.slug } });
      const team = startup !== null && request.actor?.startup?.id === startup.id;
      if (!startup || (startup.status !== 'active' && !team)) throw new HttpError(404, 'not_found');
      const after = readCursor(request.query.cursor);
      const startupId = startup.id;
      // The team also sees what is on its way, or needs attention, above the timeline.
      const underway =
        team && !after
          ? await db.post.findMany({
              where: { startupId, status: { in: ['uploading', 'processing', 'failed'] } },
              orderBy: { createdAt: 'desc' },
              include: withMedia,
            })
          : [];
      const live = await db.post.findMany({
        where: {
          startupId,
          status: 'published',
          ...(after
            ? {
                OR: [
                  { publishedAt: { lt: after.at } },
                  { publishedAt: after.at, id: { lt: after.id } },
                ],
              }
            : {}),
        },
        orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
        take: PAGE_SIZE + 1,
        include: withMedia,
      });
      const page = live.slice(0, PAGE_SIZE);
      const last = live.length > PAGE_SIZE ? page.at(-1)! : null;
      return {
        items: [...underway, ...page].map((post) => postView(post, storage, team)),
        nextCursor: last ? writeCursor(last.publishedAt!, last.id) : null,
      };
    },
  );
}
