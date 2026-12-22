export const QUEUE_NAME = 'investinder';

/** Every job, with what it carries: ids only, never personal data. */
export type Jobs = {
  /** Sample job that proves the queue works. */
  heartbeat: { sentAt: string };
  /** Checks an uploaded post, and starts or finishes its transcoding. */
  'post.process': { postId: string };
  /** Deletes the files listed in storage_deletions, after a post or an account is gone. */
  'media.delete': Record<string, never>;
  /** Clears drafts nobody finished, and picks up posts and deletions a crash left behind. */
  'posts.sweep': Record<string, never>;
  /** Works a streak out again: when a window closes, or the time to use a shield ends. */
  'streak.refresh': { startupId: string };
  /** 24 hours or 3 hours before a window closes. */
  'streak.remind': { startupId: string };
  /** Finds streaks and reminders whose job was lost. */
  'streak.sweep': Record<string, never>;
  /** Marks interest that nobody answered as expired, and drops old feed lists. */
  'connections.sweep': Record<string, never>;
};
