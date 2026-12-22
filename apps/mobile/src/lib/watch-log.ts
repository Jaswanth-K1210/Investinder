import type { ViewEvent } from '@investinder/contracts';

export const WATCH_BATCH = 10;
export const WATCH_WAIT_MS = 15_000;
/** Without a connection only the newest are kept. Losing old ones does no harm. */
export const WATCH_KEEP = 200;
const MOST_AT_ONCE = 50;

/** An event before it has an id. */
export type Watched = ViewEvent extends infer Event
  ? Event extends ViewEvent
    ? Omit<Event, 'id'>
    : never
  : never;

/** Sends what was watched in batches. Ids are made once, so sending again never counts twice. */
export function createWatchLog(options: {
  send: (events: ViewEvent[]) => Promise<void>;
  id: () => string;
}) {
  let waiting: ViewEvent[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  let sending = false;

  async function flush(): Promise<void> {
    clearTimeout(timer);
    timer = undefined;
    if (sending || waiting.length === 0) return;
    sending = true;
    const batch = waiting.slice(0, MOST_AT_ONCE);
    let sent = true;
    try {
      await options.send(batch);
      const done = new Set(batch.map((event) => event.id));
      waiting = waiting.filter((event) => !done.has(event.id));
    } catch {
      sent = false;
    }
    sending = false;
    if (sent && waiting.length >= WATCH_BATCH) return flush();
    if (waiting.length > 0) wait();
  }
  function wait() {
    timer ??= setTimeout(() => void flush(), WATCH_WAIT_MS);
  }
  return {
    add(event: Watched) {
      waiting = [...waiting, { ...event, id: options.id() } as ViewEvent].slice(-WATCH_KEEP);
      if (waiting.length === WATCH_BATCH) void flush();
      else wait();
    },
    flush: () => void flush(),
    /** Signed out: nothing may be sent for the next person. */
    clear() {
      clearTimeout(timer);
      timer = undefined;
      waiting = [];
    },
  };
}
export type WatchLog = ReturnType<typeof createWatchLog>;
