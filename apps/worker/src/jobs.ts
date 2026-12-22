import type { JobHandlers } from '@investinder/server';

export const QUEUE_NAME = 'investinder';

export type Jobs = {
  /** Sample job that proves the queue works. */
  heartbeat: { sentAt: string };
};

export interface JobDeps {
  log: (message: string, details?: Record<string, unknown>) => void;
}

export function createHandlers({ log }: JobDeps): JobHandlers<Jobs> {
  return {
    heartbeat: async ({ sentAt }) => log('heartbeat', { sentAt }),
  };
}
