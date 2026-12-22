import { ApiError, type ApiClient } from '@investinder/api-client';
import type { CreatePost, Post } from '@investinder/contracts';
import { beforeEach, describe, expect, it } from 'vitest';
import { createOutbox, type OutboxFiles } from './outbox';

const PART = 10;
type Input = Omit<CreatePost, 'media'>;

/** A small server that behaves like ours: parts stay, and one key is one post. */
function createServer() {
  const posts = new Map<string, { id: string; size: number; parts: Set<number>; status: string }>();
  const server = {
    posts,
    online: true,
    refuse: null as ApiError | null,
    published: 0,
    received: [] as number[],
    /** Goes offline after this many parts. */
    dropAfter: Infinity,
    expireOnce: false,
    api: {} as ApiClient,
  };
  const check = () => {
    if (!server.online) throw new ApiError('offline');
    if (server.refuse) throw server.refuse;
  };
  const byId = (id: string) => [...posts.values()].find((post) => post.id === id)!;
  server.api = {
    posts: {
      create: async ({ clientKey, media }: CreatePost) => {
        check();
        const post = posts.get(clientKey) ?? {
          id: `post-${posts.size + 1}`,
          size: media[0]!.size,
          parts: new Set<number>(),
          status: 'draft',
        };
        posts.set(clientKey, post);
        return { post: post as unknown as Post, mediaIds: ['m'] };
      },
      uploadUrls: async (id: string) => {
        check();
        const post = byId(id);
        const partCount = Math.ceil(post.size / PART);
        const all = Array.from({ length: partCount }, (_, i) => i + 1);
        const missing = all.filter((part) => !post.parts.has(part)).slice(0, 4);
        return {
          mediaId: 'm',
          partSize: PART,
          partCount,
          uploaded: [...post.parts],
          urls: missing.map((part) => ({ part, url: `${id}/${part}` })),
        };
      },
      publish: async (id: string) => {
        check();
        const post = byId(id);
        expect(post.parts.size).toBe(Math.ceil(post.size / PART));
        post.status = 'processing';
        server.published += 1;
        return post as unknown as Post;
      },
    },
  } as unknown as ApiClient;
  return server;
}

describe('outbox', () => {
  let server: ReturnType<typeof createServer>;
  let disk: { list: string | null; files: Map<string, number> };
  let retry: (() => void) | null;
  const input = (key: string): Input => ({
    clientKey: key,
    format: 'video',
    caption: 'Hi',
    tags: ['team'],
  });
  const picked = [{ uri: 'file:clip', contentType: 'video/mp4' as const }];

  /** A new one each time, as after the app was closed. What is on disk stays. */
  function open() {
    const files: OutboxFiles = {
      keep: async (_uri, name) => {
        disk.files.set(name, 65);
        return { name, size: 65 };
      },
      send: async (name, start, bytes, url) => {
        if (!server.online || server.received.length >= server.dropAfter) {
          server.online = false;
          throw new Error('Network request failed');
        }
        expect(start + bytes).toBeLessThanOrEqual(disk.files.get(name)!);
        if (server.expireOnce) {
          server.expireOnce = false;
          return 403;
        }
        const [id, part] = url.split('/');
        [...server.posts.values()].find((post) => post.id === id)!.parts.add(Number(part));
        server.received.push(Number(part));
        return 200;
      },
      discard: async (names) => names.forEach((name) => disk.files.delete(name)),
      load: async () => disk.list,
      save: async (text) => void (disk.list = text),
    };
    return createOutbox({
      files,
      wait: (_ms, then) => {
        retry = then;
        return () => (retry = null);
      },
    });
  }
  beforeEach(() => {
    server = createServer();
    disk = { list: null, files: new Map() };
    retry = null;
  });

  it('sends every part once, publishes, and cleans up', async () => {
    const outbox = open();
    await outbox.start('me', server.api);
    await outbox.add(input('a'), picked);
    await outbox.settled();
    expect(server.received.sort()).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(server.published).toBe(1);
    expect(outbox.items()).toEqual([]);
    expect(disk.files.size).toBe(0);
    expect(JSON.parse(disk.list!)).toEqual([]);
  });

  it('continues after the connection drops, without sending parts again', async () => {
    server.dropAfter = 3;
    const outbox = open();
    await outbox.start('me', server.api);
    await outbox.add(input('a'), picked);
    await outbox.settled();
    expect(outbox.items()[0]).toMatchObject({ state: 'waiting', reason: 'offline' });
    expect(outbox.items()[0]!.progress).toBeGreaterThan(0);
    server.online = true;
    server.dropAfter = Infinity;
    retry!();
    await outbox.settled();
    expect(server.received.sort()).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect([server.published, server.posts.size]).toEqual([1, 1]);
  });

  it('continues after the app was closed halfway, as the same post', async () => {
    server.dropAfter = 2;
    const before = open();
    await before.start('me', server.api);
    await before.add(input('a'), picked);
    await before.settled();
    server.online = true;
    server.dropAfter = Infinity;
    const after = open();
    await after.start('me', server.api);
    await after.settled();
    expect([server.published, server.posts.size]).toEqual([1, 1]);
    expect(server.received).toHaveLength(7);
  });

  it('does not publish twice when only the last answer was lost', async () => {
    const outbox = open();
    await outbox.start('me', server.api);
    await outbox.add(input('a'), picked);
    await outbox.settled();
    // The list still holds it, as if the app died right after the server said yes.
    disk.list = JSON.stringify([
      {
        key: 'a',
        owner: 'me',
        input: { ...input('a'), media: [{ contentType: 'video/mp4', size: 65 }] },
        files: ['a-0'],
        state: 'sending',
        progress: 1,
        reason: null,
      },
    ]);
    const after = open();
    await after.start('me', server.api);
    await after.settled();
    expect([server.published, server.posts.size]).toEqual([1, 1]);
    expect(after.items()).toEqual([]);
  });

  it('asks for new addresses when one has expired', async () => {
    server.expireOnce = true;
    const outbox = open();
    await outbox.start('me', server.api);
    await outbox.add(input('a'), picked);
    await outbox.settled();
    expect(server.published).toBe(1);
  });

  it('stops on a refusal, keeps it for the founder to see, and sends the next one', async () => {
    const outbox = open();
    await outbox.start('me', server.api);
    server.refuse = new ApiError('forbidden', 'suspended');
    await outbox.add(input('a'), picked);
    await outbox.settled();
    expect(outbox.items()[0]).toMatchObject({ state: 'refused', reason: 'suspended' });
    server.refuse = null;
    await outbox.add(input('b'), picked);
    await outbox.settled();
    expect(outbox.items().map((item) => item.key)).toEqual(['a']);
    await outbox.discard('a');
    expect([outbox.items().length, disk.files.size]).toEqual([0, 0]);
  });

  it('never sends one person’s update from another person’s account', async () => {
    server.online = false;
    const outbox = open();
    await outbox.start('me', server.api);
    await outbox.add(input('a'), picked);
    await outbox.settled();
    outbox.stop();
    server.online = true;
    await outbox.start('someone else', server.api);
    await outbox.settled();
    expect([server.published, outbox.items().length]).toEqual([0, 0]);
    await outbox.start('me', server.api);
    await outbox.settled();
    expect(server.published).toBe(1);
  });

  it('opens even when the saved list is broken', async () => {
    disk.list = '[{"key":';
    const outbox = open();
    await outbox.start('me', server.api);
    expect(outbox.items()).toEqual([]);
  });
});
