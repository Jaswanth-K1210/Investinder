import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { PostFailure } from '@investinder/contracts';
import { durationProblem, HASH_BYTES, isDuplicate, postPoints } from '@investinder/core';
import type { Db, Prisma } from '@investinder/db';
import type { Jobs } from '../jobs';
import type { JobQueue } from '../queue/types';
import type { Storage } from '../storage/types';
import { inspect, writePicture } from './ffmpeg';
import type { Transcoder } from './transcoder';

export interface MediaDeps {
  db: Db;
  storage: Storage;
  transcoder: Transcoder;
  queue: JobQueue<Jobs>;
  now: () => Date;
  /** After a post goes live. Later phases rebuild the streak and tell followers here. */
  onPublished?: (post: { id: string; startupId: string }) => Promise<void>;
}

const CHECK_AGAIN_MS = 10_000;
/** Processing takes a minute or two. After this long, something was lost. */
const STUCK_MS = 15 * 60_000;
export const DRAFT_DAYS = 7;

export const processJobId = (postId: string, tries: number): string => `process-${postId}-${tries}`;
export const originalPrefix = (postId: string): string => `originals/${postId}/`;
export const outputPrefix = (postId: string): string => `media/${postId}/`;
export const allFiles = (postId: string): string[] => [
  originalPrefix(postId),
  outputPrefix(postId),
];

/** Call this inside the transaction that deletes the row, then enqueue 'media.delete'. */
export async function scheduleDeletion(
  tx: Prisma.TransactionClient,
  prefixes: string[],
): Promise<void> {
  await tx.storageDeletion.createMany({ data: prefixes.map((prefix) => ({ prefix })) });
}

export async function deleteFiles({ db, storage }: Pick<MediaDeps, 'db' | 'storage'>) {
  for (;;) {
    const rows = await db.storageDeletion.findMany({ take: 100, orderBy: { id: 'asc' } });
    if (rows.length === 0) return;
    for (const { id, prefix } of rows) {
      await storage.deleteAll(prefix);
      await db.storageDeletion.deleteMany({ where: { id } });
    }
  }
}

const joinHashes = (hashes: Uint8Array[]): Uint8Array<ArrayBuffer> =>
  new Uint8Array(Buffer.concat(hashes));
const splitHashes = (bytes: Uint8Array): Uint8Array[] =>
  Array.from({ length: bytes.length / HASH_BYTES }, (_, i) =>
    bytes.subarray(i * HASH_BYTES, (i + 1) * HASH_BYTES),
  );

/** One change to a startup's posts at a time, so two copies cannot both pass as the first. */
export const lockStartup = (tx: Prisma.TransactionClient, startupId: string) =>
  tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${startupId}, 0))`;

/** Safe to run twice, and to run again after a crash: each step first looks at what is done. */
export async function processPost(deps: MediaDeps, postId: string): Promise<void> {
  const { db, storage, transcoder } = deps;
  const post = await db.post.findUnique({
    where: { id: postId },
    include: { media: { orderBy: { position: 'asc' } } },
  });
  if (post?.status !== 'processing') return;
  const video = post.format !== 'text_photo';

  let waiting = false;
  for (const asset of post.media) {
    if (asset.status === 'ready') continue;
    const base = `${outputPrefix(post.id)}${asset.position}/`;
    if (asset.status === 'transcoding') {
      const status = await transcoder.status(asset.transcodeRef!);
      if (status === 'failed') {
        // Forget the failed run, so the next try starts a new one.
        await db.mediaAsset.update({ where: { id: asset.id }, data: { status: 'waiting' } });
        throw new Error('Transcoding failed');
      }
      if (status === 'running') waiting = true;
      else
        await db.mediaAsset.update({
          where: { id: asset.id },
          data: { status: 'ready', playbackKey: `${base}index.m3u8` },
        });
      continue;
    }

    const folder = await mkdtemp(join(tmpdir(), 'investinder-check-'));
    try {
      const source = join(folder, 'source');
      await storage.download(asset.originalKey!, source);
      const found = await inspect(source, video ? 'video' : 'photo');
      if (!found) return await reject(deps, post.id, video ? 'not_a_video' : 'not_a_photo');
      const problem = found.seconds === null ? null : durationProblem(found.seconds);
      if (problem) return await reject(deps, post.id, problem);

      const picture = join(folder, 'picture.jpg');
      const from = video ? 'video' : 'photo';
      await writePicture(source, picture, { from, maxWidth: 720 });
      await storage.put(`${base}thumb.jpg`, picture, 'image/jpeg');
      if (!video) {
        await writePicture(source, picture, { from, maxWidth: 1440 });
        await storage.put(`${base}photo.jpg`, picture, 'image/jpeg');
      }
      const reference = video
        ? await transcoder.start({
            id: `${asset.id}-${post.processTries}`,
            sourceKey: asset.originalKey!,
            outputPrefix: base,
            width: found.width,
            height: found.height,
          })
        : null;
      await db.mediaAsset.update({
        where: { id: asset.id },
        data: {
          status: video ? 'transcoding' : 'ready',
          transcodeRef: reference,
          durationMs: found.seconds === null ? null : Math.round(found.seconds * 1000),
          width: found.width,
          height: found.height,
          thumbnailKey: `${base}thumb.jpg`,
          playbackKey: video ? null : `${base}photo.jpg`,
          frameHashes: joinHashes(found.hashes),
        },
      });
      if (video) waiting = true;
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  }

  if (waiting) {
    // The local transcoder is already done. MediaConvert needs a moment.
    const done = await finishedAlready(deps, post.id);
    if (!done) {
      await deps.queue.enqueue(
        'post.process',
        { postId },
        // Its own id: the job that is running now still holds the usual one.
        {
          jobId: `check-${postId}-${deps.now().getTime()}`,
          runAt: new Date(deps.now().getTime() + CHECK_AGAIN_MS),
        },
      );
      return;
    }
    return processPost(deps, postId);
  }
  await publish(deps, post.id, post.startupId);
}

async function finishedAlready({ db, transcoder }: MediaDeps, postId: string): Promise<boolean> {
  const running = await db.mediaAsset.findMany({ where: { postId, status: 'transcoding' } });
  for (const asset of running)
    if ((await transcoder.status(asset.transcodeRef!)) === 'running') return false;
  return true;
}

async function publish(deps: MediaDeps, postId: string, startupId: string): Promise<void> {
  const live = await deps.db.$transaction(async (tx) => {
    await lockStartup(tx, startupId);
    const post = await tx.post.findUnique({ where: { id: postId }, include: { media: true } });
    if (post?.status !== 'processing') {
      // Deleted while it was being processed: what was just written has to go too.
      if (post?.status === 'removed') await scheduleDeletion(tx, allFiles(postId));
      return false;
    }
    const mine = post.media.map((asset) => splitHashes(asset.frameHashes!));
    // Deleted posts still count as earlier posts, so deleting and posting again earns nothing.
    const others = await tx.mediaAsset.findMany({
      where: {
        frameHashes: { not: null },
        post: { startupId, id: { not: postId }, status: { in: ['published', 'removed'] } },
      },
      select: {
        frameHashes: true,
        post: { select: { id: true, publishedAt: true, duplicateAt: true } },
      },
    });
    const copies = others.filter((other) => {
      const theirs = splitHashes(other.frameHashes!);
      return mine.some((hashes) => isDuplicate(hashes, theirs));
    });
    const isEarlier = (at: Date) =>
      at < post.publishedAt! || at.getTime() === post.publishedAt!.getTime();
    const original = copies.find((copy) => isEarlier(copy.post.publishedAt!));
    await tx.post.update({
      where: { id: postId },
      data: {
        status: 'published',
        readyAt: deps.now(),
        failure: null,
        basePoints: postPoints(post.format, (post.media[0]?.durationMs ?? 0) / 1000),
        duplicateAt: original ? deps.now() : null,
        duplicateOfId: original?.post.id ?? null,
      },
    });
    // Processing can finish out of order: a later copy may already be live.
    const later = copies.filter((copy) => !isEarlier(copy.post.publishedAt!));
    if (!original && later.length > 0)
      await tx.post.updateMany({
        where: { id: { in: later.map((copy) => copy.post.id) }, duplicateAt: null },
        data: { duplicateAt: deps.now(), duplicateOfId: postId },
      });
    // The original is no longer needed, and may show more than the founder meant to publish.
    await scheduleDeletion(tx, [originalPrefix(postId)]);
    return true;
  });
  await deps.queue.enqueue('media.delete', {});
  if (live) await deps.onPublished?.({ id: postId, startupId });
}

async function reject(deps: MediaDeps, postId: string, failure: PostFailure): Promise<void> {
  await deps.db.$transaction(async (tx) => {
    const { count } = await tx.post.updateMany({
      where: { id: postId, status: 'processing' },
      data: { status: 'failed', failure },
    });
    // After our own failure the original stays, so that trying again needs no new upload.
    if (count === 1 && failure !== 'processing') await scheduleDeletion(tx, allFiles(postId));
  });
  await deps.queue.enqueue('media.delete', {});
}

/** Called after the last try. The founder can press "Try again", and keeps the original time. */
export const failProcessing = (deps: MediaDeps, postId: string): Promise<void> =>
  reject(deps, postId, 'processing');

/** Repairs what a crash left behind, and removes drafts that nobody finished within a week. */
export async function sweepPosts(deps: MediaDeps): Promise<number> {
  const { db, storage, queue, now } = deps;
  await deleteFiles(deps);
  const stuck = await db.post.findMany({
    where: { status: 'processing', updatedAt: { lt: new Date(now().getTime() - STUCK_MS) } },
    select: { id: true, processTries: true },
    take: 200,
  });
  for (const { id, processTries } of stuck)
    await queue.enqueue('post.process', { postId: id }, { jobId: processJobId(id, processTries) });

  const old = await db.post.findMany({
    where: {
      publishedAt: null,
      status: { in: ['draft', 'uploading'] },
      createdAt: { lt: new Date(now().getTime() - DRAFT_DAYS * 86_400_000) },
    },
    include: { media: true },
    take: 200,
  });
  for (const post of old) {
    for (const { originalKey, uploadId } of post.media)
      if (originalKey && uploadId) await storage.cancelUpload({ key: originalKey, uploadId });
    await storage.deleteAll(originalPrefix(post.id));
    await db.post.deleteMany({ where: { id: post.id, publishedAt: null } });
  }
  return old.length;
}

/** The post jobs, for the worker and for tests. */
export const createPostHandlers = (deps: MediaDeps) => ({
  'post.process': ({ postId }: Jobs['post.process']) => processPost(deps, postId),
  'media.delete': () => deleteFiles(deps),
  'posts.sweep': async () => void (await sweepPosts(deps)),
});
