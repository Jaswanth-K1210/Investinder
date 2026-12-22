import { randomUUID } from 'node:crypto';
import { postSchema, type CreatePost, type PostDraft } from '@investinder/contracts';
import { run } from '@investinder/server';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { clip, photo, reencoded, withFalseLength } from '../testing/clips';
import { createHarness, type Harness, type Person } from '../testing/harness';

type Founder = Person & { startupId: string; slug: string };

describe('posts and video', () => {
  let h: Harness;
  beforeAll(async () => void (h = await createHarness()));
  afterEach(() => h.reset());
  afterAll(() => h.close());

  const videoPost = (file: Buffer, change: Partial<CreatePost> = {}): CreatePost => ({
    clientKey: randomUUID(),
    format: 'video',
    caption: 'We washed 1,100 boxes',
    tags: ['product'],
    media: [{ contentType: 'video/mp4', size: file.length }],
    ...change,
  });
  async function start(founder: Founder, input: CreatePost): Promise<PostDraft> {
    const { status, body } = await h.call(founder, 'POST', '/posts', input);
    expect([status, body.error]).toEqual([201, undefined]);
    return body;
  }
  /** Uploads and publishes, and lets the worker finish. */
  async function post(founder: Founder, file: Buffer, change: Partial<CreatePost> = {}) {
    const { post, mediaIds } = await start(founder, videoPost(file, change));
    await h.upload(founder, post.id, mediaIds[0]!, file);
    expect((await h.call(founder, 'POST', `/posts/${post.id}/publish`)).status).toBe(200);
    expect(await h.runJobs()).toEqual([]);
    return timeline(founder, founder, post.id);
  }
  async function timeline(as: Person | null, founder: Founder, id: string) {
    const { body } = await h.call(as, 'GET', `/startups/${founder.slug}/posts`);
    return body.items.find((item: { id: string }) => item.id === id);
  }

  it('publishes a clip: guests can play it, and the original stays private and is deleted', async () => {
    h.media.transcoder = h.ffmpeg;
    const founder = await h.founder();
    const file = clip(32);
    const { post, mediaIds } = await start(founder, videoPost(file));
    expect(await timeline(null, founder, post.id)).toBeUndefined();
    await h.upload(founder, post.id, mediaIds[0]!, file);
    const published = await h.call(founder, 'POST', `/posts/${post.id}/publish`);
    expect(published.body).toMatchObject({ status: 'processing', media: { playbackUrl: null } });
    expect(published.body.publishedAt).toBe(h.clock.now.toISOString());
    expect(await timeline(null, founder, post.id)).toBeUndefined();

    h.clock.forward(3 * 60_000);
    expect(await h.runJobs()).toEqual([]);
    const live = postSchema.parse(await timeline(null, founder, post.id));
    expect(live).toMatchObject({ status: 'published', points: 1, failure: null, duplicate: false });
    // Processing took three minutes and did not move the time.
    expect(live.publishedAt).toBe(published.body.publishedAt);
    expect(live.media!.durationSeconds).toBeCloseTo(32, 0);
    expect(live.media).toMatchObject({ width: 360, height: 640 });

    const get = (url: string) => h.app.inject({ method: 'GET', url: new URL(url).pathname });
    const playlist = await get(live.media!.playbackUrl!);
    expect(playlist.statusCode).toBe(200);
    expect(playlist.body).toContain('#EXT-X-ENDLIST');
    const segment = /^part-.*$/m.exec(playlist.body)![0];
    expect((await get(new URL(segment, live.media!.playbackUrl!).href)).statusCode).toBe(200);
    expect((await get(live.media!.thumbnailUrl!)).headers['content-type']).toBe('image/jpeg');
    // A real player reads the playlist and all its parts to the end.
    const path = await h.storage.publicFile(`media/${post.id}/0/index.m3u8`);
    const played = await run('ffprobe', [
      ...['-v', 'error', '-count_packets', '-select_streams', 'v:0', '-of', 'csv=p=0'],
      ...['-show_entries', 'stream=codec_name,width,height,nb_read_packets', path!],
    ]);
    expect(played.toString().trim()).toMatch(/^h264,360,640,19\d/);

    expect(await h.test.db.storageDeletion.count()).toBe(0);
    const original = await h.app.inject({
      method: 'GET',
      url: `/local-storage/originals/${post.id}/0`,
    });
    expect(original.statusCode).toBe(404);
    expect(await h.files()).not.toContain('0');
  });

  it('continues an interrupted upload where it stopped, as one post', async () => {
    const founder = await h.founder();
    // Three parts. The content does not matter, because nothing is processed here.
    const file = Buffer.alloc(20 * 1024 * 1024, 7);
    const input = videoPost(file);
    const first = await start(founder, input);
    await h.upload(founder, first.post.id, first.mediaIds[0]!, file, { only: 1 });
    expect(await h.call(founder, 'POST', `/posts/${first.post.id}/publish`)).toMatchObject({
      status: 409,
      body: { error: 'upload_incomplete' },
    });

    // The app was closed. It sends the same request again and finds the same post.
    const again = await h.call<PostDraft>(founder, 'POST', '/posts', input);
    expect(again.body.post.id).toBe(first.post.id);
    const state = await h.call(founder, 'POST', `/posts/${first.post.id}/upload-url`, {
      mediaId: first.mediaIds[0],
    });
    expect(state.body.uploaded).toEqual([1]);
    expect(state.body.urls.map((item: { part: number }) => item.part)).toEqual([2, 3]);
    await h.upload(founder, first.post.id, first.mediaIds[0]!, file);

    const one = await h.call(founder, 'POST', `/posts/${first.post.id}/publish`);
    h.clock.forward(60_000);
    const two = await h.call(founder, 'POST', `/posts/${first.post.id}/publish`);
    expect(two.body.publishedAt).toBe(one.body.publishedAt);
    expect(await h.test.db.post.count()).toBe(1);
    expect(h.queue.pending().filter((job) => job.name === 'post.process')).toHaveLength(1);
  });

  it('makes one post when the same request arrives twice at once', async () => {
    const founder = await h.founder();
    const input = videoPost(clip(32));
    const replies = await Promise.all(
      [1, 2, 3].map(() => h.call(founder, 'POST', '/posts', input)),
    );
    expect(new Set(replies.map((reply) => reply.body.post.id)).size).toBe(1);
    expect(await h.test.db.post.count()).toBe(1);
  });

  it('refuses a renamed file, a 10 second clip and a 2 minute clip', async () => {
    const founder = await h.founder();
    const playlist = Buffer.from(
      '#EXTM3U\n#EXTINF:30,\nhttp://127.0.0.1/secret.ts\n#EXT-X-ENDLIST',
    );
    for (const [file, failure] of [
      [Buffer.from('MZ this is a program, not a video'.repeat(50)), 'not_a_video'],
      [playlist, 'not_a_video'],
      [Buffer.concat([Buffer.from('\0\0\0\x20ftypisom'), Buffer.alloc(4000, 9)]), 'not_a_video'],
      [photo(), 'not_a_video'],
      [clip(10), 'too_short'],
      [clip(120), 'too_long'],
    ] as const) {
      const result = await post(founder, file);
      expect([result.status, result.failure, result.points]).toEqual(['failed', failure, 0]);
      expect(await timeline(null, founder, result.id)).toBeUndefined();
      expect(await h.call(founder, 'POST', `/posts/${result.id}/publish`)).toMatchObject({
        status: 409,
        body: { error: 'needs_new_file' },
      });
    }
    expect(await h.files()).toEqual([]);
  });

  it('measures the length itself, whatever the file claims', async () => {
    const founder = await h.founder();
    expect(await post(founder, withFalseLength(clip(10), 45))).toMatchObject({
      status: 'failed',
      failure: 'too_short',
    });
    expect(await post(founder, withFalseLength(clip(120), 45))).toMatchObject({
      status: 'failed',
      failure: 'too_long',
    });
  });

  it('gives a 20 second clip no points, and publishes it', async () => {
    expect(await post(await h.founder(), clip(20))).toMatchObject({
      status: 'published',
      points: 0,
    });
  });

  it('finds a copy, also after it was saved again, and after the first was deleted', async () => {
    const founder = await h.founder();
    const first = await post(founder, clip(32));
    await h.later(3_600_000, founder);
    const same = await post(founder, clip(32));
    expect(same).toMatchObject({ status: 'published', points: 0, duplicate: true });
    // Guests see the post, but not that it was flagged.
    expect(await timeline(null, founder, same.id)).toMatchObject({ duplicate: false });
    await h.later(3_600_000, founder);
    expect(
      await post(founder, reencoded(32), {
        media: [{ contentType: 'video/quicktime', size: reencoded(32).length }],
      }),
    ).toMatchObject({ points: 0, duplicate: true });
    await h.later(3_600_000, founder);
    expect(await post(founder, clip(32, 2))).toMatchObject({ points: 1, duplicate: false });

    await h.call(founder, 'DELETE', `/posts/${first.id}`);
    await h.runJobs();
    await h.later(3_600_000, founder);
    expect(await post(founder, clip(32))).toMatchObject({ points: 0, duplicate: true });
    // Another startup is not compared.
    expect(await post(await h.founder('Bilal'), clip(32))).toMatchObject({ points: 1 });
  });

  it('flags the later copy even when it finishes processing first', async () => {
    const founder = await h.founder();
    const ids: string[] = [];
    for (let i = 0; i < 2; i += 1) {
      const { post, mediaIds } = await start(founder, videoPost(clip(32)));
      await h.upload(founder, post.id, mediaIds[0]!, clip(32));
      await h.call(founder, 'POST', `/posts/${post.id}/publish`);
      ids.push(post.id);
      h.clock.forward(1_000);
    }
    await h.queue.cancel(`process-${ids[0]}-1`);
    await h.runJobs();
    expect(await timeline(founder, founder, ids[1]!)).toMatchObject({ points: 1 });
    await h.queue.enqueue('post.process', { postId: ids[0]! });
    await h.runJobs();
    expect(await timeline(founder, founder, ids[0]!)).toMatchObject({
      points: 1,
      duplicate: false,
    });
    expect(await timeline(founder, founder, ids[1]!)).toMatchObject({ points: 0, duplicate: true });
  });

  it('publishes text with photos, without the place where they were taken', async () => {
    const founder = await h.founder();
    const file = photo();
    expect(file.includes('home address')).toBe(true);
    const { post, mediaIds } = await start(founder, {
      clientKey: randomUUID(),
      format: 'text_photo',
      caption: 'First hire started today',
      tags: ['team'],
      media: [1, 2].map(() => ({ contentType: 'image/jpeg', size: file.length })),
    });
    for (const id of mediaIds) await h.upload(founder, post.id, id, file);
    await h.call(founder, 'POST', `/posts/${post.id}/publish`);
    expect(await h.runJobs()).toEqual([]);
    const live = await timeline(null, founder, post.id);
    expect(live).toMatchObject({ points: 0.5, media: { playbackUrl: null } });
    expect(live.photos).toHaveLength(2);
    const shown = await h.app.inject({ method: 'GET', url: new URL(live.photos[0]).pathname });
    expect(shown.rawPayload.length).toBeGreaterThan(1000);
    expect(shown.rawPayload.includes('home address')).toBe(false);
  });

  it('tells the founder when processing fails, and trying again keeps the first time', async () => {
    const founder = await h.founder();
    const { post, mediaIds } = await start(founder, videoPost(clip(32)));
    await h.upload(founder, post.id, mediaIds[0]!, clip(32));
    const { body } = await h.call(founder, 'POST', `/posts/${post.id}/publish`);
    const working = h.media.transcoder;
    h.media.transcoder = {
      start: () => Promise.reject(new Error('No capacity')),
      status: async () => 'running',
    };
    for (let i = 0; i < 3; i += 1) {
      expect(await h.runJobs()).toHaveLength(1);
      h.clock.forward(60_000);
    }
    expect(await timeline(founder, founder, post.id)).toMatchObject({
      status: 'failed',
      failure: 'processing',
    });
    h.media.transcoder = working;
    await h.later(24 * 3_600_000, founder);
    await h.call(founder, 'POST', `/posts/${post.id}/publish`);
    expect(await h.runJobs()).toEqual([]);
    expect(await timeline(founder, founder, post.id)).toMatchObject({
      status: 'published',
      points: 1,
      failure: null,
      publishedAt: body.publishedAt,
    });
  });

  it('waits for a slow transcoder and starts it only once', async () => {
    const founder = await h.founder();
    const { post, mediaIds } = await start(founder, videoPost(clip(32)));
    await h.upload(founder, post.id, mediaIds[0]!, clip(32));
    await h.call(founder, 'POST', `/posts/${post.id}/publish`);
    const working = h.media.transcoder;
    let status: 'running' | 'done' = 'running';
    const started: string[] = [];
    h.media.transcoder = {
      start: async (input) => {
        started.push(input.id);
        return 'job-1';
      },
      status: async () => status,
    };
    try {
      for (let i = 0; i < 3; i += 1) {
        await h.runJobs();
        h.clock.forward(11_000);
      }
      expect(await timeline(founder, founder, post.id)).toMatchObject({ status: 'processing' });
      status = 'done';
      await h.runJobs();
      expect(await timeline(founder, founder, post.id)).toMatchObject({ status: 'published' });
      expect(started).toHaveLength(1);
    } finally {
      h.media.transcoder = working;
    }
  });

  it('picks up a post whose job was lost', async () => {
    const founder = await h.founder();
    const { post, mediaIds } = await start(founder, videoPost(clip(32)));
    await h.upload(founder, post.id, mediaIds[0]!, clip(32));
    await h.call(founder, 'POST', `/posts/${post.id}/publish`);
    await h.queue.close();
    // updatedAt is written by the database client, so the clock starts from the real time here.
    await h.later(Date.now() + 16 * 60_000 - h.clock.now.getTime(), founder);
    await h.queue.enqueue('posts.sweep', {});
    expect(await h.runJobs()).toEqual([]);
    expect(await timeline(founder, founder, post.id)).toMatchObject({ status: 'published' });
  });

  it('removes drafts nobody finished after a week', async () => {
    const founder = await h.founder();
    const file = Buffer.alloc(9 * 1024 * 1024, 1);
    const { post, mediaIds } = await start(founder, videoPost(file));
    await h.upload(founder, post.id, mediaIds[0]!, file, { only: 1 });
    expect(await h.files()).toHaveLength(1);
    h.clock.forward(6 * 86_400_000);
    await h.queue.enqueue('posts.sweep', {});
    await h.runJobs();
    expect(await h.test.db.post.count()).toBe(1);
    h.clock.forward(2 * 86_400_000);
    await h.queue.enqueue('posts.sweep', {});
    await h.runJobs();
    expect(await h.test.db.post.count()).toBe(0);
    expect(await h.files()).toEqual([]);
  });

  it('edits words but never media, and shows that it was edited', async () => {
    const founder = await h.founder();
    const { id } = await post(founder, clip(32));
    const edit = (body: object) => h.call(founder, 'PATCH', `/posts/${id}`, body);
    expect(
      (await edit({ caption: 'We washed 1,100 boxes', tags: ['product'] })).body.editedAt,
    ).toBe(null);
    h.clock.forward(60_000);
    const { body } = await edit({ caption: 'New words', tags: ['team', 'pivot'] });
    expect(body).toMatchObject({ caption: 'New words', editedAt: h.clock.now.toISOString() });
    expect((await edit({ caption: 'x', tags: ['product'], media: [] })).status).toBe(400);
    expect((await edit({ caption: 'x', tags: [] })).status).toBe(400);
  });

  it('deletes words and media at once, and keeps what the streak is counted from', async () => {
    h.media.transcoder = h.ffmpeg;
    const founder = await h.founder();
    const { id } = await post(founder, clip(32));
    expect((await h.files()).length).toBeGreaterThan(10);
    expect((await h.call(founder, 'DELETE', `/posts/${id}`)).status).toBe(204);
    await h.runJobs();
    expect(await h.files()).toEqual([]);
    expect(await timeline(founder, founder, id)).toBeUndefined();
    const row = await h.test.db.post.findUniqueOrThrow({ where: { id } });
    expect(row).toMatchObject({ caption: '', tags: [], basePoints: 1, status: 'removed' });
    expect(row.publishedAt).not.toBeNull();
    expect((await h.call(founder, 'DELETE', `/posts/${id}`)).status).toBe(404);
  });

  it('deletes media when the account goes, also while a clip is being processed', async () => {
    h.media.transcoder = h.ffmpeg;
    const founder = await h.founder();
    await post(founder, clip(32));
    const { post: second, mediaIds } = await start(founder, videoPost(clip(32, 2)));
    await h.upload(founder, second.id, mediaIds[0]!, clip(32, 2));
    await h.call(founder, 'POST', `/posts/${second.id}/publish`);
    expect((await h.call(founder, 'DELETE', '/me')).status).toBe(204);
    expect(await h.runJobs()).toEqual([]);
    expect(await h.files()).toEqual([]);
    expect(await h.test.db.post.count()).toBe(0);
  });

  it('lets nobody touch another startup’s posts, and guests only read', async () => {
    const [a, b] = [await h.founder(), await h.founder('Bilal')];
    const { post } = await start(a, videoPost(clip(32)));
    const investor = await h.investor();
    for (const [who, status] of [
      [b, 404],
      [investor, 403],
      [null, 401],
    ] as const) {
      const id = post.id;
      expect([
        (await h.call(who, 'POST', '/posts', who === b ? {} : videoPost(clip(32)))).status,
        (await h.call(who, 'POST', `/posts/${id}/upload-url`, { mediaId: id })).status,
        (await h.call(who, 'POST', `/posts/${id}/publish`)).status,
        (await h.call(who, 'PATCH', `/posts/${id}`, { caption: '', tags: ['team'] })).status,
        (await h.call(who, 'DELETE', `/posts/${id}`)).status,
      ]).toEqual([who === b ? 400 : status, status, status, status, status]);
    }
    expect((await h.call(a, 'DELETE', '/posts/not-an-id')).status).toBe(404);
  });

  it('refuses uploads that are altered, too large or too late', async () => {
    const founder = await h.founder();
    const file = Buffer.alloc(1000, 1);
    const { post, mediaIds } = await start(founder, videoPost(file));
    const { body } = await h.call(founder, 'POST', `/posts/${post.id}/upload-url`, {
      mediaId: mediaIds[0],
    });
    const url = body.urls[0].url.replace('http://localhost', '') as string;
    const put = (path: string, payload: Buffer) =>
      h.app
        .inject({
          method: 'PUT',
          url: path,
          payload,
          headers: { 'content-type': 'application/octet-stream' },
        })
        .then((response) => response.statusCode);
    expect(await put(url, Buffer.alloc(1001))).toBe(403);
    expect(await put(url, Buffer.alloc(999))).toBe(403);
    expect(await put(`${url.slice(0, -4)}AAAA`, file)).toBe(403);
    expect(await put(url, file)).toBe(200);
    h.clock.forward(3_601_000);
    expect(await put(url, file)).toBe(403);
  });

  it('refuses the wrong files and words before anything is uploaded', async () => {
    const founder = await h.founder();
    const file = { contentType: 'video/mp4', size: 1000 };
    const picture = { contentType: 'image/jpeg', size: 1000 };
    for (const change of [
      { media: [] },
      { media: [file, file] },
      { media: [picture] },
      { media: [{ ...file, size: 800 * 1024 * 1024 }] },
      { media: [{ contentType: 'application/pdf', size: 10 }] },
      { format: 'text_photo', media: [picture], caption: ' ' },
      { format: 'text_photo', media: [] },
      { tags: ['a', 'b'] },
      { tags: ['team', 'team'] },
      { caption: 'x'.repeat(501) },
      { durationSeconds: 40 },
    ])
      expect(
        (await h.call(founder, 'POST', '/posts', videoPost(clip(32), change as never))).status,
      ).toBe(400);
    expect(await h.test.db.post.count()).toBe(0);
  });

  it('pages through the timeline, newest first, without gaps or repeats', async () => {
    const founder = await h.founder();
    await h.test.db.post.createMany({
      data: Array.from({ length: 45 }, (_, i) => ({
        startupId: founder.startupId,
        clientKey: randomUUID(),
        format: 'video' as const,
        status: 'published' as const,
        caption: String(i),
        // Pairs share a time, so the page must also order by id.
        publishedAt: new Date(h.clock.now.getTime() - Math.floor(i / 2) * 60_000),
      })),
    });
    const seen: string[] = [];
    let cursor = '';
    do {
      const { body } = await h.call(
        null,
        'GET',
        `/startups/${founder.slug}/posts?cursor=${cursor}`,
      );
      seen.push(...body.items.map((item: { id: string }) => item.id));
      cursor = body.nextCursor ?? '';
    } while (cursor);
    expect(seen).toHaveLength(45);
    expect(new Set(seen).size).toBe(45);
    expect((await h.call(null, 'GET', `/startups/${founder.slug}`)).body.postCount).toBe(45);
    expect((await h.call(null, 'GET', `/startups/${founder.slug}/posts?cursor=x`)).status).toBe(
      400,
    );
  });
});
