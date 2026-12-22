import { ApiError, type ApiClient } from '@investinder/api-client';
import type { CreatePost } from '@investinder/contracts';

/** Storage and network for files. The phone and the browser each have their own. */
export interface OutboxFiles {
  /** Copies a picked file to a place the system will not clean up, and returns its name and size. */
  keep(uri: string, name: string): Promise<{ name: string; size: number }>;
  /** Sends one part to a signed address. Returns the HTTP status, and rejects without a network. */
  send(name: string, start: number, bytes: number, url: string): Promise<number>;
  discard(names: string[]): Promise<void>;
  load(): Promise<string | null>;
  save(text: string): Promise<void>;
}

export interface OutboxItem {
  /** Also the clientKey, so that sending again can never make a second post. */
  key: string;
  /** The account it belongs to. Someone else on this phone never sends it. */
  owner: string;
  input: CreatePost;
  files: string[];
  state: 'waiting' | 'sending' | 'refused';
  /** 0 to 1. */
  progress: number;
  reason: string | null;
}
export interface PickedFile {
  uri: string;
  contentType: CreatePost['media'][number]['contentType'];
}

const PARTS_AT_ONCE = 3;
const RETRY_MS = [5_000, 15_000, 60_000, 300_000];
/** Trying again cannot help with these: the founder has to change something. */
const FINAL = new Set(['invalid', 'forbidden', 'conflict', 'not_found']);

export interface Outbox {
  items(): readonly OutboxItem[];
  subscribe(listener: () => void): () => void;
  /** Reads what an earlier run of the app left behind, and carries on. */
  start(owner: string, api: ApiClient): Promise<void>;
  stop(): void;
  add(input: Omit<CreatePost, 'media'>, files: PickedFile[]): Promise<void>;
  /** Tries again now: when the app opens, or the connection is back. */
  kick(): void;
  discard(key: string): Promise<void>;
  /** For tests: resolves when nothing is being sent. */
  settled(): Promise<void>;
}

export function createOutbox(options: {
  files: OutboxFiles;
  onPublished?: () => void;
  wait?: (ms: number, then: () => void) => () => void;
}): Outbox {
  const { files, onPublished } = options;
  const wait =
    options.wait ??
    ((ms, then) => {
      const timer = setTimeout(then, ms);
      return () => clearTimeout(timer);
    });
  let all: OutboxItem[] = [];
  let mine: OutboxItem[] = [];
  let session: { owner: string; api: ApiClient } | null = null;
  let running: Promise<void> | null = null;
  let cancelWait: (() => void) | null = null;
  let failures = 0;
  const listeners = new Set<() => void>();

  function show(): void {
    mine = all.filter((item) => item.owner === session?.owner);
    for (const listener of listeners) listener();
  }
  async function store(next: OutboxItem[]): Promise<void> {
    all = next;
    show();
    await files.save(JSON.stringify(all));
  }
  const change = (key: string, part: Partial<OutboxItem>) => {
    all = all.map((item) => (item.key === key ? { ...item, ...part } : item));
    show();
  };

  async function sendFile(
    api: ApiClient,
    item: OutboxItem,
    postId: string,
    index: number,
    id: string,
  ) {
    const name = item.files[index]!;
    const size = item.input.media[index]!.size;
    let refused = 0;
    for (;;) {
      const state = await api.posts.uploadUrls(postId, id);
      let sent = state.uploaded.length;
      const report = () =>
        change(item.key, { progress: (index + sent / state.partCount) / item.files.length });
      report();
      if (state.urls.length === 0) return;
      const queue = [...state.urls];
      let failed = false;
      await Promise.all(
        Array.from({ length: PARTS_AT_ONCE }, async () => {
          for (let next = queue.shift(); next && !failed; next = queue.shift()) {
            const start = (next.part - 1) * state.partSize;
            const bytes = Math.min(state.partSize, size - start);
            const status = await files.send(name, start, bytes, next.url).catch(() => {
              throw new ApiError('offline');
            });
            if (status >= 200 && status < 300) {
              sent += 1;
              report();
            } else failed = true;
          }
        }),
      );
      // A refused address has usually expired. Ask for new ones, but not forever.
      if (failed && (refused += 1) > 3) throw new ApiError('server', 'upload_refused');
    }
  }

  async function send(api: ApiClient, item: OutboxItem): Promise<void> {
    change(item.key, { state: 'sending', reason: null });
    const { post, mediaIds } = await api.posts.create(item.input);
    if (post.status === 'draft' || post.status === 'uploading') {
      for (const [index, id] of mediaIds.entries()) await sendFile(api, item, post.id, index, id);
      await api.posts.publish(post.id);
    }
    await store(all.filter((other) => other.key !== item.key));
    await files.discard(item.files);
  }

  async function run(): Promise<void> {
    while (session) {
      const { api, owner } = session;
      const item = all.find((next) => next.owner === owner && next.state !== 'refused');
      if (!item) return;
      try {
        await send(api, item);
        failures = 0;
        onPublished?.();
      } catch (error) {
        const known = error instanceof ApiError ? error : new ApiError('server');
        // Discarded while it was being sent.
        if (!all.some((other) => other.key === item.key)) continue;
        if (FINAL.has(known.code)) {
          await store(
            all.map((other) =>
              other.key === item.key ? { ...other, state: 'refused', reason: known.reason } : other,
            ),
          );
          continue;
        }
        change(item.key, { state: 'waiting', reason: known.code });
        const delay = RETRY_MS[Math.min(failures, RETRY_MS.length - 1)]!;
        failures += 1;
        cancelWait = wait(delay, () => outbox.kick());
        return;
      }
    }
  }

  const outbox: Outbox = {
    items: () => mine,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    async start(owner, api) {
      session = { owner, api };
      const text = await files.load().catch(() => null);
      let saved: OutboxItem[] = [];
      try {
        saved = text ? (JSON.parse(text) as OutboxItem[]) : [];
      } catch {
        // A half-written list. The files are gone from it, but the app must still open.
      }
      const known = new Set(all.map((item) => item.key));
      all = [
        ...saved
          .filter((item) => !known.has(item.key))
          .map((item) =>
            item.state === 'sending' ? { ...item, state: 'waiting' as const } : item,
          ),
        ...all,
      ];
      show();
      outbox.kick();
    },
    stop() {
      session = null;
      cancelWait?.();
      show();
    },
    async add(input, picked) {
      if (!session) throw new ApiError('unauthorized');
      const kept: { name: string; size: number }[] = [];
      for (const [index, file] of picked.entries())
        kept.push(await files.keep(file.uri, `${input.clientKey}-${index}`));
      const item: OutboxItem = {
        key: input.clientKey,
        owner: session.owner,
        input: {
          ...input,
          media: kept.map(({ size }, index) => ({
            contentType: picked[index]!.contentType,
            size,
          })),
        },
        files: kept.map(({ name }) => name),
        state: 'waiting',
        progress: 0,
        reason: null,
      };
      await store([...all, item]);
      outbox.kick();
    },
    kick() {
      cancelWait?.();
      cancelWait = null;
      running ??= run().finally(() => {
        running = null;
      });
    },
    async discard(key) {
      const item = all.find((other) => other.key === key);
      if (!item) return;
      await store(all.filter((other) => other !== item));
      await files.discard(item.files);
    },
    async settled() {
      while (running) await running;
    },
  };
  return outbox;
}
