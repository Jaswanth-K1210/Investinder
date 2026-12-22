import type {
  Cooldown,
  Health,
  Interest,
  InvestorProfile,
  Match,
  Meeting,
  Message,
  NewPost,
  Page,
  Post,
  ProposeMeeting,
  Reel,
  SendMessage,
  StartupAnalytics,
  StartupProfile,
  StreakControls,
  Tag,
} from '@investinder/contracts';

export type Me =
  | { role: 'investor'; name: string; investor: InvestorProfile }
  | { role: 'startup'; name: string; startupId: string; startupSlug: string; owner: boolean };

/**
 * Everything a screen can ask for. Screens use only this interface, so the mock can be replaced
 * by the real API without changing them. Every method rejects with ApiError.
 */
export interface ApiClient {
  health(): Promise<Health>;
  me(): Promise<Me>;
  feed: {
    discover(cursor?: string | null): Promise<Page<Reel>>;
    following(cursor?: string | null): Promise<Page<Reel>>;
  };
  startups: {
    get(slug: string): Promise<StartupProfile>;
    posts(slug: string, cursor?: string | null): Promise<Page<Post>>;
    follow(id: string): Promise<void>;
    unfollow(id: string): Promise<void>;
    pass(id: string): Promise<Cooldown>;
  };
  interests: {
    express(startupId: string, postId: string): Promise<Interest>;
    /** Investors get the ones they sent, startups the ones they received. Newest first. */
    list(): Promise<Interest[]>;
    accept(id: string): Promise<Interest>;
    decline(id: string): Promise<Interest>;
    withdraw(id: string): Promise<Interest>;
  };
  cooldowns: { list(): Promise<Cooldown[]> };
  matches: {
    list(): Promise<Match[]>;
    get(id: string): Promise<Match>;
    unmatch(id: string): Promise<void>;
    /** Newest first. */
    messages(id: string, cursor?: string | null): Promise<Page<Message>>;
    send(id: string, message: SendMessage): Promise<Message>;
    markRead(id: string): Promise<void>;
    meetings(id: string): Promise<Meeting[]>;
    proposeMeeting(id: string, meeting: ProposeMeeting): Promise<Meeting>;
  };
  meetings: {
    choose(id: string, slot: string): Promise<Meeting>;
    cancel(id: string): Promise<Meeting>;
  };
  posts: {
    publish(post: NewPost): Promise<Post>;
    edit(id: string, change: { caption: string; tags: Tag[] }): Promise<Post>;
    remove(id: string): Promise<void>;
  };
  streak: {
    controls(): Promise<StreakControls>;
    useShield(): Promise<StreakControls>;
  };
  analytics: { startup(): Promise<StartupAnalytics> };
}
