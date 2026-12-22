import type { Post, PostFailure, Tag } from '@investinder/contracts';
import type { Prisma } from '@investinder/db';
import type { Storage } from '@investinder/server';

export const withMedia = {
  media: { orderBy: { position: 'asc' } },
} satisfies Prisma.PostInclude;
export type PostRow = Prisma.PostGetPayload<{ include: typeof withMedia }>;

/** Points a post earns right now. Duplicates and removed posts earn nothing. */
export const earnedPoints = (post: Pick<PostRow, 'basePoints' | 'duplicateAt' | 'removedAt'>) =>
  post.duplicateAt || post.removedAt ? 0 : post.basePoints;

/** `team` adds what only the founder's side may see. */
export function postView(post: PostRow, storage: Storage, team: boolean): Post {
  const live = post.status === 'published';
  const url = (key: string | null | undefined) => (live && key ? storage.publicUrl(key) : null);
  const first = post.media[0];
  const photos = post.format === 'text_photo';
  return {
    id: post.id,
    startupId: post.startupId,
    format: post.format,
    caption: post.caption,
    tags: post.tags as Tag[],
    status: post.status,
    points: earnedPoints(post),
    media: first
      ? {
          playbackUrl: photos ? null : url(first.playbackKey),
          thumbnailUrl: url(first.thumbnailKey),
          durationSeconds: first.durationMs === null ? null : first.durationMs / 1000,
          width: first.width,
          height: first.height,
        }
      : null,
    metrics: null,
    publishedAt: post.publishedAt?.toISOString() ?? null,
    editedAt: post.editedAt?.toISOString() ?? null,
    photos: photos ? post.media.flatMap((asset) => url(asset.playbackKey) ?? []) : [],
    failure: team ? (post.failure as PostFailure | null) : null,
    duplicate: team && post.duplicateAt !== null,
  };
}
