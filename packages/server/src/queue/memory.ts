import {
  assertJobId,
  DEFAULT_ATTEMPTS,
  RETRY_DELAY_MS,
  type JobHandlers,
  type JobMap,
  type JobQueue,
  type OnJobError,
} from './types';

interface Entry {
  id: string;
  name: string;
  data: unknown;
  dueAt: number;
  attempt: number;
  attempts: number;
  everyMs?: number;
}

export interface MemoryQueue<Jobs extends JobMap = JobMap> extends JobQueue<Jobs> {
  /** Runs every job that is due, including jobs those jobs add. Tests drive time through `now`. */
  runDue(handlers: JobHandlers<Jobs>): Promise<number>;
  /** Polls in the background, for local development. Returns a stop function. */
  start(handlers: JobHandlers<Jobs>, pollMs?: number): () => void;
  pending(): { id: string; name: string; dueAt: Date }[];
}

/**
 * Local replacement for BullMQ. It lives in one process and forgets everything on exit, so it
 * cannot prove restarts, concurrency or Redis timing: see docs/docker-pending.md.
 */
export function createMemoryQueue<Jobs extends JobMap>(
  options: { now?: () => Date; onError?: OnJobError } = {},
): MemoryQueue<Jobs> {
  const now = (): number => (options.now?.() ?? new Date()).getTime();
  const entries = new Map<string, Entry>();
  let sequence = 0;
  let running: Promise<number> | undefined;

  async function drain(handlers: JobHandlers<Jobs>): Promise<number> {
    let ran = 0;
    for (;;) {
      const next = [...entries.values()]
        .filter((entry) => entry.dueAt <= now())
        .sort((a, b) => a.dueAt - b.dueAt)[0];
      if (!next) return ran;
      entries.delete(next.id);
      if (next.everyMs) entries.set(next.id, { ...next, dueAt: now() + next.everyMs });
      ran += 1;
      try {
        await handlers[next.name as keyof Jobs & string](next.data as never);
      } catch (error) {
        const final = next.attempt >= next.attempts;
        options.onError?.(
          { name: next.name, attempt: next.attempt, final, data: next.data },
          error,
        );
        if (!final && !next.everyMs) {
          const dueAt = now() + RETRY_DELAY_MS * 2 ** (next.attempt - 1);
          entries.set(next.id, { ...next, attempt: next.attempt + 1, dueAt });
        }
      }
    }
  }

  const queue: MemoryQueue<Jobs> = {
    async enqueue(name, data, { jobId, runAt, attempts = DEFAULT_ATTEMPTS } = {}) {
      if (jobId) assertJobId(jobId);
      const id = jobId ?? `auto-${(sequence += 1)}`;
      if (entries.has(id)) return;
      const dueAt = Math.max(runAt?.getTime() ?? 0, now());
      entries.set(id, { id, name, data: structuredClone(data), dueAt, attempt: 1, attempts });
    },
    async every(name, ms, data) {
      const id = `every-${name}`;
      entries.set(id, { id, name, data, dueAt: now() + ms, attempt: 1, attempts: 1, everyMs: ms });
    },
    async cancel(jobId) {
      entries.delete(jobId);
    },
    async close() {
      entries.clear();
    },
    runDue(handlers) {
      running ??= drain(handlers).finally(() => {
        running = undefined;
      });
      return running;
    },
    start(handlers, pollMs = 250) {
      const timer = setInterval(() => void queue.runDue(handlers), pollMs);
      return () => clearInterval(timer);
    },
    pending: () =>
      [...entries.values()].map(({ id, name, dueAt }) => ({ id, name, dueAt: new Date(dueAt) })),
  };
  return queue;
}
