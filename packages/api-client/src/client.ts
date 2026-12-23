import type {
  Account,
  ChangeCadence,
  CreatePost,
  EditPost,
  PostDraft,
  UploadState,
  CreateStartup,
  PutInvestorProfile,
  UpdateAccount,
  UpdateStartup,
  Cooldown,
  Health,
  Interest,
  InvestorProfile,
  Match,
  Meeting,
  Message,
  Page,
  Post,
  ProposeMeeting,
  Reel,
  SendMessage,
  StartupAnalytics,
  StartupProfile,
  StreakControls,
  ViewEvent,
} from '@investinder/contracts';

/**
 * Everything a screen can ask for. Screens use only this interface, so the mock can be replaced
 * by the real API without changing them. Every method rejects with ApiError.
 */
export interface ApiClient {
  health(): Promise<Health>;
  auth: {
    startEmail(email: string): Promise<void>;
    verifyEmail(email: string, code: string): Promise<Account>;
    withIdToken(
      provider: 'google' | 'apple',
      input: { idToken: string; nonce: string; name?: string },
    ): Promise<Account>;
    withLinkedIn(input: { code: string; redirectUri: string }): Promise<Account>;
    signOut(): Promise<void>;
    /** Ends every session of this person. Needs a connection, unlike signOut. */
    signOutEverywhere(): Promise<void>;
  };
  account: {
    get(): Promise<Account>;
    update(change: UpdateAccount): Promise<Account>;
    /** Deletes the account and everything that belongs to it. */
    remove(): Promise<void>;
    saveInvestor(profile: PutInvestorProfile): Promise<InvestorProfile>;
    submitInvestor(): Promise<InvestorProfile>;
  };
  feed: {
    discover(cursor?: string | null): Promise<Page<Reel>>;
    following(cursor?: string | null): Promise<Page<Reel>>;
  };
  startups: {
    create(startup: CreateStartup): Promise<StartupProfile>;
    update(id: string, change: UpdateStartup): Promise<StartupProfile>;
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
  /** What an investor watched, in batches. Sending the same events again counts them once. */
  views: { send(events: ViewEvent[]): Promise<void> };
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
    /** The same `clientKey` always finds the same post. */
    create(post: CreatePost): Promise<PostDraft>;
    uploadUrls(postId: string, mediaId: string): Promise<UploadState>;
    /** Also tries again after our own processing failed. */
    publish(id: string): Promise<Post>;
    edit(id: string, change: EditPost): Promise<Post>;
    remove(id: string): Promise<void>;
  };
  streak: {
    controls(): Promise<StreakControls>;
    /** `closedAt` names the missed window, so sending it twice uses one shield. */
    useShield(closedAt: string): Promise<StreakControls>;
    changeCadence(next: ChangeCadence): Promise<StreakControls>;
  };
  analytics: { startup(): Promise<StartupAnalytics> };
}
