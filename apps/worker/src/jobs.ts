import {
  createPostHandlers,
  createStreakHandlers,
  failProcessing,
  sweepConnections,
  type JobHandlers,
  type JobQueue,
  type Jobs,
  type MediaDeps,
  type OnJobError,
} from '@investinder/server';

export type Log = (message: string, details?: Record<string, unknown>) => void;

export function createHandlers(deps: { log: Log; media: MediaDeps }): JobHandlers<Jobs> {
  return {
    heartbeat: async ({ sentAt }) => deps.log('heartbeat', { sentAt }),
    ...createPostHandlers(deps.media),
    ...createStreakHandlers(deps.media),
    'connections.sweep': () => sweepConnections(deps.media),
  };
}

/** Logs the kind of error only: messages can repeat what a query or a job carried. */
export function createJobErrorHandler(deps: { log: Log; media: MediaDeps }): OnJobError {
  return (job, error) => {
    const { name, attempt, final } = job;
    deps.log('job failed', { job: name, attempt, final, error: (error as Error)?.name });
    if (name !== 'post.process' || !final) return;
    const { postId } = job.data as Jobs['post.process'];
    failProcessing(deps.media, postId).catch((problem: Error) =>
      deps.log('could not mark a post as failed', { error: problem.name }),
    );
  };
}

export async function scheduleRepeating(queue: JobQueue<Jobs>): Promise<void> {
  await queue.every('posts.sweep', 5 * 60_000, {});
  await queue.every('streak.sweep', 5 * 60_000, {});
  await queue.every('connections.sweep', 60 * 60_000, {});
}
