export interface EnqueueOptions {
  /** Same id twice is one job. Letters, digits, dots, dashes and underscores only. */
  jobId?: string;
  /** Run no earlier than this moment. */
  runAt?: Date;
  /** Total tries, including the first. */
  attempts?: number;
}

export type JobMap = Record<string, unknown>;

/** Everything that adds work depends on this, never on BullMQ. */
export interface JobQueue<Jobs extends JobMap = JobMap> {
  enqueue<Name extends keyof Jobs & string>(
    name: Name,
    data: Jobs[Name],
    options?: EnqueueOptions,
  ): Promise<void>;
  /** Repeats forever. Calling it again with the same name replaces the schedule. */
  every<Name extends keyof Jobs & string>(name: Name, ms: number, data: Jobs[Name]): Promise<void>;
  cancel(jobId: string): Promise<void>;
  close(): Promise<void>;
}

/** Handlers must be safe to run twice with the same data. */
export type JobHandlers<Jobs extends JobMap = JobMap> = {
  [Name in keyof Jobs & string]: (data: Jobs[Name]) => Promise<void>;
};

export type OnJobError = (
  /** `data` is for reacting to a last failed try. Never log it. */
  job: { name: string; attempt: number; final: boolean; data?: unknown },
  error: unknown,
) => void;

export const DEFAULT_ATTEMPTS = 3;
export const RETRY_DELAY_MS = 1_000;

export function assertJobId(jobId: string): void {
  if (!/^[\w.-]+$/.test(jobId)) throw new Error(`Invalid job id: ${jobId}`);
}
