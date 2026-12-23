import {
  createPostSchema,
  type CreatePost,
  proposeMeetingSchema,
  sendMessageSchema,
  toPassTotal,
  type Account,
  type Cooldown,
  type Interest,
  type InvestorProfile,
  type Match,
  type Meeting,
  type Message,
  type Page,
  type Post,
  type StreakControls,
  type Reel,
  type Relationship,
  type StartupProfile,
  type StartupSummary,
} from '@investinder/contracts';
import {
  applyInterestAction,
  canExpressInterest,
  effectiveStatus,
  interestExpiresAt,
  isHiddenByPass,
  recordPass,
  retryAt,
  type InterestAction,
  type InterestRecord,
  type PassState,
} from '@investinder/core';
import type { ApiClient } from '../client';
import { ApiError } from '../error';
import { createSeed, mockId, type SeedStartup } from './seed';

type Persona = 'investor' | 'startup';

interface StoredInterest extends InterestRecord {
  id: string;
  startupId: string;
  investorId: string;
  postId: string;
  matchId: string | null;
}
interface StoredMatch {
  id: string;
  startupId: string;
  investorId: string;
  createdAt: Date;
  closed: boolean;
}
interface StoredMessage {
  id: string;
  clientId: string;
  matchId: string;
  from: Persona;
  body: string;
  sentAt: Date;
  readAt: Date | null;
}
interface StoredMeeting extends Omit<Meeting, 'proposedByMe'> {
  by: Persona;
}

export interface MockWorld {
  clientFor(persona: Persona): ApiClient;
  /** For demos of the offline state. */
  setOffline(offline: boolean): void;
}

export interface MockOptions {
  now?: () => Date;
  /** Simulated network delay. */
  latencyMs?: number;
}

const PAGE_SIZE = 10;
const demoOnly = (): Promise<never> => Promise.reject(new ApiError('forbidden', 'demo_only'));
const HOUR = 3_600_000;

function page<Item>(
  items: Item[],
  cursor: string | null | undefined,
  size = PAGE_SIZE,
): Page<Item> {
  const start = cursor ? Number(cursor) : 0;
  const end = start + size;
  return { items: items.slice(start, end), nextCursor: end < items.length ? String(end) : null };
}

/**
 * One fictional world seen by two people: an investor and a startup founder. Interest from one
 * side shows up on the other, so the whole flow can be demonstrated on one phone.
 */
export function createMockWorld({
  now = () => new Date(),
  latencyMs = 0,
}: MockOptions = {}): MockWorld {
  const seed = createSeed(now());
  const { startups, investors } = seed;

  const drafts: { id: string; input: Required<CreatePost> }[] = [];
  let posts = seed.posts;
  const investor = investors[0]!;
  const founderStartup = startups[0]!;
  const follows = new Set<string>([startups[2]!.id, startups[3]!.id, startups[5]!.id]);
  const passes = new Map<string, PassState>();
  const passStreaks = new Map<string, number>();
  const interests: StoredInterest[] = [];
  const matches: StoredMatch[] = [];
  const messages: StoredMessage[] = [];
  const meetings: StoredMeeting[] = [];
  let shieldAvailable = true;
  let cadenceChangedAt: Date | null = null;
  const streakControls = (): StreakControls => {
    const { panel } = founderStartup;
    const missed = panel.windows.find((window) => window.status === 'at_risk');
    const latest = panel.cadenceChanges.at(-1) ?? panel;
    const allowedAt = cadenceChangedAt && new Date(cadenceChangedAt.getTime() + 30 * 86_400_000);
    return {
      shieldAvailable,
      atRiskWindow: missed
        ? { firstDay: missed.firstDay, lastDay: missed.lastDay, closedAt: missed.closesAt }
        : null,
      shieldDeadline: missed
        ? new Date(Date.parse(missed.closesAt) + 86_400_000).toISOString()
        : null,
      cadenceChangeAllowedAt: allowedAt && allowedAt > now() ? allowedAt.toISOString() : null,
      chosen: { cadenceDays: latest.cadenceDays, timeZone: latest.timeZone },
    };
  };
  let offline = false;
  let sequence = 0;
  const nextId = (): string => mockId(9, (sequence += 1));
  const ago = (hours: number): Date => new Date(now().getTime() - hours * HOUR);

  // Starting state: an active chat, a request the founder can answer, and one running cooldown.
  matches.push({
    id: nextId(),
    startupId: startups[2]!.id,
    investorId: investor.id,
    createdAt: ago(50),
    closed: false,
  });
  for (const [from, body, hours] of [
    ['startup', 'Thanks for following along. Happy to answer anything about the weekly close.', 49],
    ['investor', 'The setback post stood out. How did you find out why they left?', 47],
    ['startup', 'We called all of them. Three picked up, and all three said the same thing.', 3],
  ] as const) {
    messages.push({
      id: nextId(),
      clientId: nextId(),
      matchId: matches[0]!.id,
      from,
      body,
      sentAt: ago(hours),
      readAt: hours > 10 ? ago(hours - 1) : null,
    });
  }
  interests.push({
    id: nextId(),
    startupId: founderStartup.id,
    investorId: investors[1]!.id,
    postId: posts.find((post) => post.startupId === founderStartup.id)!.id,
    status: 'pending',
    createdAt: ago(6),
    respondedAt: null,
    unmatchedAt: null,
    matchId: null,
  });
  passes.set(startups[9]!.id, recordPass(null, ago(24 * 9)));
  passStreaks.set(startups[9]!.id, 6);

  const summary = ({
    id,
    slug,
    name,
    oneLiner,
    sector,
    stage,
    city,
    badges,
    panel,
  }: SeedStartup): StartupSummary => ({
    id,
    slug,
    name,
    oneLiner,
    sector,
    stage,
    city,
    badges,
    streak: {
      current: panel.current,
      longest: panel.longest,
      cadenceDays: panel.cadenceDays,
      atRisk: panel.atRisk,
    },
  });
  const need = <Value>(value: Value | undefined): Value => {
    if (value === undefined) throw new ApiError('not_found');
    return value;
  };
  const startupById = (id: string): SeedStartup => need(startups.find((item) => item.id === id));
  const investorById = (id: string): InvestorProfile =>
    need(investors.find((item) => item.id === id));
  const postsOf = (startupId: string): Post[] =>
    posts
      .filter((post) => post.startupId === startupId && post.status === 'published')
      .sort((a, b) => b.publishedAt!.localeCompare(a.publishedAt!));
  const newestPostAt = (startupId: string): Date | null => {
    const newest = postsOf(startupId)[0];
    return newest ? new Date(newest.publishedAt!) : null;
  };
  const latestInterest = (startupId: string): StoredInterest | null =>
    interests
      .filter((item) => item.startupId === startupId && item.investorId === investor.id)
      .at(-1) ?? null;
  const openMatch = (startupId: string): StoredMatch | undefined =>
    matches.find(
      (item) => item.startupId === startupId && item.investorId === investor.id && !item.closed,
    );

  const interestView = (stored: StoredInterest): Interest => ({
    id: stored.id,
    status: effectiveStatus(stored, now()),
    createdAt: stored.createdAt.toISOString(),
    expiresAt: interestExpiresAt(stored.createdAt).toISOString(),
    respondedAt: stored.respondedAt?.toISOString() ?? null,
    retryAt: retryAt(stored)?.toISOString() ?? null,
    startup: summary(startupById(stored.startupId)),
    investor: investorById(stored.investorId),
    triggerPost: posts.find((post) => post.id === stored.postId) ?? null,
    matchId: stored.matchId,
  });
  const cooldownView = (startupId: string, pass: PassState): Cooldown => ({
    startup: summary(startupById(startupId)),
    passCount: pass.count,
    passedAt: pass.lastPassedAt.toISOString(),
    hiddenUntil: pass.hiddenUntil.toISOString(),
  });

  function clientFor(persona: Persona): ApiClient {
    const relationship = (startupId: string): Relationship => {
      if (persona !== 'investor') {
        return { following: false, interest: null, matchId: null, hiddenUntil: null };
      }
      const pass = passes.get(startupId);
      const interest = latestInterest(startupId);
      return {
        following: follows.has(startupId),
        interest: interest && effectiveStatus(interest, now()),
        matchId: openMatch(startupId)?.id ?? null,
        hiddenUntil: pass && now() < pass.hiddenUntil ? pass.hiddenUntil.toISOString() : null,
      };
    };
    const reel = (post: Post): Reel => {
      const startup = startupById(post.startupId);
      const pass = passes.get(startup.id);
      const newPosts = pass
        ? postsOf(startup.id).filter((item) => new Date(item.publishedAt!) > pass.lastPassedAt)
            .length
        : 0;
      return {
        post,
        startup: summary(startup),
        relationship: relationship(startup.id),
        sinceLastSeen:
          pass && newPosts > 0
            ? {
                newPosts,
                streakThen: passStreaks.get(startup.id) ?? 0,
                streakNow: startup.panel.current,
              }
            : null,
      };
    };
    const inMatch = (id: string): StoredMatch => {
      const match = matches.find((item) => item.id === id);
      const mine =
        match &&
        (persona === 'investor'
          ? match.investorId === investor.id
          : match.startupId === founderStartup.id);
      if (!mine) throw new ApiError('not_found');
      return match;
    };
    const openChat = (id: string): StoredMatch => {
      const match = inMatch(id);
      if (match.closed) throw new ApiError('conflict', 'match_closed');
      return match;
    };
    const messageView = (stored: StoredMessage, match: StoredMatch): Message => ({
      id: stored.id,
      clientId: stored.clientId,
      matchId: stored.matchId,
      mine: stored.from === persona,
      senderName:
        stored.from === 'investor'
          ? investorById(match.investorId).name
          : startupById(match.startupId).name,
      body: stored.body,
      sentAt: stored.sentAt.toISOString(),
      readAt: stored.readAt?.toISOString() ?? null,
    });
    const chatOf = (match: StoredMatch): StoredMessage[] =>
      messages.filter((item) => item.matchId === match.id);
    const matchView = (match: StoredMatch): Match => {
      const chat = chatOf(match);
      const last = chat.at(-1);
      return {
        id: match.id,
        status: match.closed ? 'closed' : 'active',
        createdAt: match.createdAt.toISOString(),
        startup: summary(startupById(match.startupId)),
        investor: investorById(match.investorId),
        lastMessage: last ? messageView(last, match) : null,
        unread: chat.filter((item) => item.from !== persona && !item.readAt).length,
      };
    };
    const meetingView = ({ by, ...meeting }: StoredMeeting): Meeting => ({
      ...meeting,
      proposedByMe: by === persona,
    });
    const only = (role: Persona): void => {
      if (persona !== role) throw new ApiError('forbidden', `${role}_only`);
    };
    const act = (id: string, action: InterestAction): Interest => {
      only(action === 'withdraw' ? 'investor' : 'startup');
      const stored = need(interests.find((item) => item.id === id));
      const owner =
        action === 'withdraw'
          ? stored.investorId === investor.id
          : stored.startupId === founderStartup.id;
      if (!owner) throw new ApiError('not_found');
      const status = applyInterestAction(stored, action, now());
      if (!status) throw new ApiError('conflict', 'interest_closed');
      if (stored.status === status) return interestView(stored);
      stored.status = status;
      stored.respondedAt = now();
      if (status === 'accepted') {
        const match = {
          id: nextId(),
          startupId: stored.startupId,
          investorId: stored.investorId,
          createdAt: now(),
          closed: false,
        };
        matches.push(match);
        stored.matchId = match.id;
      }
      return interestView(stored);
    };
    const ownPost = (id: string): Post => {
      only('startup');
      return need(posts.find((post) => post.id === id && post.startupId === founderStartup.id));
    };
    const ownMeeting = (id: string): StoredMeeting => {
      const meeting = need(meetings.find((item) => item.id === id));
      openChat(meeting.matchId);
      return meeting;
    };

    const api: ApiClient = {
      health: async () => ({ status: 'ok', service: 'mock', time: now().toISOString() }),
      // The prototype signs nobody in: both people are always there, and nothing about them changes.
      auth: {
        startEmail: demoOnly,
        verifyEmail: demoOnly,
        withIdToken: demoOnly,
        withLinkedIn: demoOnly,
        signOut: demoOnly,
        signOutEverywhere: demoOnly,
      },
      account: {
        get: async (): Promise<Account> => ({
          id: persona === 'investor' ? investor.id : founderStartup.id,
          email: `${persona}@example.com`,
          name: persona === 'investor' ? investor.name : 'Asha',
          role: persona,
          missing: [],
          requiredConsents: [],
          startup:
            persona === 'startup'
              ? { id: founderStartup.id, slug: founderStartup.slug, role: 'owner' }
              : null,
          investor: persona === 'investor' ? investor : null,
        }),
        update: demoOnly,
        remove: demoOnly,
        saveInvestor: demoOnly,
        submitInvestor: demoOnly,
      },
      feed: {
        discover: async (cursor) => {
          only('investor');
          const reels = startups
            .filter(({ id }) => {
              if (openMatch(id) || isHiddenByPass(passes.get(id) ?? null, newestPostAt(id), now()))
                return false;
              const decision = canExpressInterest({
                verified: true,
                latest: latestInterest(id),
                now: now(),
              });
              return decision.ok;
            })
            .flatMap(({ id }) => postsOf(id).slice(0, 1));
          return page(reels.map(reel), cursor);
        },
        following: async (cursor) => {
          only('investor');
          const reels = posts
            .filter((post) => follows.has(post.startupId) && post.status === 'published')
            .sort((a, b) => b.publishedAt!.localeCompare(a.publishedAt!));
          return page(reels.map(reel), cursor);
        },
      },
      startups: {
        create: demoOnly,
        update: demoOnly,
        get: async (slug): Promise<StartupProfile> => {
          const startup = need(startups.find((item) => item.slug === slug));
          return {
            ...summary(startup),
            about: startup.about,
            websiteUrl: null,
            joinedAt: startup.joinedAt.toISOString(),
            followers: startup.followers + (follows.has(startup.id) ? 1 : 0),
            postCount: postsOf(startup.id).length,
            panel: startup.panel,
            relationship: relationship(startup.id),
          };
        },
        posts: async (slug, cursor) =>
          page(postsOf(need(startups.find((item) => item.slug === slug)).id), cursor),
        follow: async (id) => {
          only('investor');
          follows.add(startupById(id).id);
        },
        unfollow: async (id) => {
          only('investor');
          follows.delete(id);
        },
        pass: async (id) => {
          only('investor');
          const startup = startupById(id);
          const pass = recordPass(passes.get(id) ?? null, now());
          passes.set(id, pass);
          passStreaks.set(id, startup.panel.current);
          return cooldownView(id, pass);
        },
      },
      interests: {
        express: async (startupId, postId) => {
          only('investor');
          const startup = startupById(startupId);
          if (!postsOf(startup.id).some((post) => post.id === postId))
            throw new ApiError('not_found');
          const latest = latestInterest(startupId);
          const decision = canExpressInterest({
            verified: investor.verification === 'verified',
            latest,
            now: now(),
          });
          if (!decision.ok) {
            if (decision.reason === 'already_pending') return interestView(latest!);
            throw new ApiError(
              'conflict',
              decision.reason,
              decision.retryAt?.toISOString() ?? null,
            );
          }
          const stored: StoredInterest = {
            id: nextId(),
            startupId,
            investorId: investor.id,
            postId,
            status: 'pending',
            createdAt: now(),
            respondedAt: null,
            unmatchedAt: null,
            matchId: null,
          };
          interests.push(stored);
          passes.delete(startupId);
          return interestView(stored);
        },
        list: async () =>
          interests
            .filter((item) =>
              persona === 'investor'
                ? item.investorId === investor.id
                : item.startupId === founderStartup.id,
            )
            .map(interestView)
            .reverse(),
        accept: async (id) => act(id, 'accept'),
        decline: async (id) => act(id, 'decline'),
        withdraw: async (id) => act(id, 'withdraw'),
      },
      views: { send: async () => only('investor') },
      cooldowns: {
        list: async () => {
          only('investor');
          return [...passes]
            .filter(([, pass]) => now() < pass.hiddenUntil)
            .map(([id, pass]) => cooldownView(id, pass))
            .sort((a, b) => a.hiddenUntil.localeCompare(b.hiddenUntil));
        },
      },
      matches: {
        list: async () =>
          matches
            .filter(
              (item) =>
                !item.closed &&
                (persona === 'investor'
                  ? item.investorId === investor.id
                  : item.startupId === founderStartup.id),
            )
            .map(matchView)
            .sort((a, b) =>
              (b.lastMessage?.sentAt ?? b.createdAt).localeCompare(
                a.lastMessage?.sentAt ?? a.createdAt,
              ),
            ),
        get: async (id) => matchView(inMatch(id)),
        unmatch: async (id) => {
          const match = inMatch(id);
          if (match.closed) return;
          match.closed = true;
          const interest = interests.find((item) => item.matchId === id);
          if (interest) interest.unmatchedAt = now();
        },
        messages: async (id, cursor) => {
          const match = inMatch(id);
          return page(
            chatOf(match)
              .map((item) => messageView(item, match))
              .reverse(),
            cursor,
            30,
          );
        },
        send: async (id, input) => {
          const match = openChat(id);
          const parsed = sendMessageSchema.safeParse(input);
          if (!parsed.success) throw new ApiError('invalid', 'message');
          const existing = chatOf(match).find((item) => item.clientId === parsed.data.clientId);
          if (existing) return messageView(existing, match);
          const stored: StoredMessage = {
            id: nextId(),
            matchId: id,
            from: persona,
            sentAt: now(),
            readAt: null,
            ...parsed.data,
          };
          messages.push(stored);
          return messageView(stored, match);
        },
        markRead: async (id) => {
          for (const item of chatOf(inMatch(id))) if (item.from !== persona) item.readAt ??= now();
        },
        meetings: async (id) => {
          inMatch(id);
          return meetings.filter((item) => item.matchId === id).map(meetingView);
        },
        proposeMeeting: async (id, input) => {
          openChat(id);
          const parsed = proposeMeetingSchema.safeParse(input);
          if (!parsed.success || parsed.data.slots.some((slot) => new Date(slot) <= now())) {
            throw new ApiError('invalid', 'meeting');
          }
          const meeting: StoredMeeting = {
            id: nextId(),
            matchId: id,
            status: 'proposed',
            by: persona,
            chosenSlot: null,
            ...parsed.data,
          };
          meetings.push(meeting);
          return meetingView(meeting);
        },
      },
      meetings: {
        choose: async (id, slot) => {
          const meeting = ownMeeting(id);
          if (meeting.by === persona) throw new ApiError('forbidden', 'other_side_chooses');
          if (meeting.status === 'cancelled' || !meeting.slots.includes(slot))
            throw new ApiError('conflict', 'slot');
          if (meeting.chosenSlot && meeting.chosenSlot !== slot)
            throw new ApiError('conflict', 'slot');
          Object.assign(meeting, { status: 'confirmed', chosenSlot: slot });
          return meetingView(meeting);
        },
        cancel: async (id) => {
          const meeting = ownMeeting(id);
          meeting.status = 'cancelled';
          return meetingView(meeting);
        },
      },
      posts: {
        create: async (input) => {
          only('startup');
          const parsed = createPostSchema.safeParse(input);
          if (!parsed.success) throw new ApiError('invalid', 'post');
          const existing = drafts.find((draft) => draft.input.clientKey === input.clientKey);
          const { id, input: known } = existing ?? { id: nextId(), input: parsed.data };
          if (!existing) drafts.push({ id, input: known });
          return {
            post: {
              id,
              startupId: founderStartup.id,
              format: known.format,
              caption: known.caption,
              tags: known.tags,
              status: posts.some((post) => post.id === id) ? 'published' : 'draft',
              points: 0,
              media: null,
              metrics: null,
              publishedAt: null,
              editedAt: null,
              photos: [],
              failure: null,
              duplicate: false,
            },
            mediaIds: known.media.map(() => id),
          };
        },
        // There are no real files here, so every part has already arrived.
        uploadUrls: async (_postId, mediaId) => ({
          mediaId,
          partSize: 1,
          partCount: 1,
          uploaded: [1],
          urls: [],
        }),
        publish: async (id) => {
          only('startup');
          const draft = drafts.find((item) => item.id === id);
          const live = posts.find((item) => item.id === id);
          if (live) return live;
          if (!draft) throw new ApiError('not_found');
          const { format, caption, tags, media } = draft.input;
          // For a sample clip, the size stands for its length in milliseconds.
          const timedFormat = format === 'video' || format === 'screen_recording';
          const durationSeconds = timedFormat ? media[0]!.size / 1000 : null;
          const timed = format === 'video' || format === 'screen_recording';
          const points =
            format === 'text_photo' ? 0.5 : timed && (durationSeconds ?? 0) < 29.75 ? 0 : 1;
          const at = now().toISOString();
          const post: Post = {
            id,
            startupId: founderStartup.id,
            format,
            caption,
            tags,
            status: 'published',
            points,
            media:
              format === 'metrics_card'
                ? null
                : {
                    playbackUrl: timed ? 'mock:clip/0' : null,
                    thumbnailUrl: 'mock:photo/0',
                    durationSeconds,
                    width: 360,
                    height: 640,
                  },
            metrics:
              format === 'metrics_card'
                ? {
                    provider: 'razorpay',
                    trustLabel: 'verified_source',
                    periodStart: ago(168).toISOString(),
                    periodEnd: at,
                    fetchedAt: at,
                    values: [{ key: 'revenue', label: 'Revenue', value: 51_900, currency: 'INR' }],
                  }
                : null,
            publishedAt: at,
            editedAt: null,
            photos: format === 'text_photo' ? ['mock:photo/0'] : [],
            failure: null,
            duplicate: false,
          };
          posts = [post, ...posts];
          return post;
        },
        edit: async (id, { caption, tags }) => {
          const post = ownPost(id);
          const edited = { ...post, caption, tags, editedAt: now().toISOString() };
          posts = posts.map((item) => (item.id === id ? edited : item));
          return edited;
        },
        remove: async (id) => {
          ownPost(id);
          posts = posts.filter((item) => item.id !== id);
        },
      },
      streak: {
        controls: async () => {
          only('startup');
          return streakControls();
        },
        useShield: async (closedAt) => {
          only('startup');
          const { panel } = founderStartup;
          const missed = panel.windows.find(
            (window) => window.status === 'at_risk' && window.closesAt === closedAt,
          );
          if (!missed) throw new ApiError('conflict', 'nothing_at_risk');
          missed.status = 'shielded';
          panel.atRisk = false;
          panel.shieldsUsed += 1;
          shieldAvailable = false;
          return streakControls();
        },
        changeCadence: async ({ cadenceDays, timeZone }) => {
          only('startup');
          const { panel } = founderStartup;
          const { chosen, cadenceChangeAllowedAt } = streakControls();
          if (cadenceChangeAllowedAt)
            throw new ApiError('conflict', 'too_soon', cadenceChangeAllowedAt);
          const zone = chosen.timeZone !== timeZone;
          const pace = chosen.cadenceDays !== cadenceDays;
          if (!zone && !pace) throw new ApiError('conflict', 'no_change');
          const day = (panel.openWindow?.closesAt ?? now().toISOString()).slice(0, 10);
          const what = zone && pace ? 'both' : zone ? 'time_zone' : 'cadence';
          panel.cadenceChanges.push({ day, cadenceDays, timeZone, what });
          cadenceChangedAt = now();
          return streakControls();
        },
      },
      analytics: {
        startup: async () => {
          only('startup');
          const own = postsOf(founderStartup.id);
          return {
            days: 30,
            views: 1_284,
            completionRate: 0.58,
            newFollowers: 37,
            passes: toPassTotal(passes.has(founderStartup.id) ? 24 : 23),
            funnel: {
              viewers: 402,
              profileVisits: 96,
              interests: interests.filter((item) => item.startupId === founderStartup.id).length,
              matches: matches.filter((item) => item.startupId === founderStartup.id).length,
            },
            topReels: own.slice(0, 5).map((post, index) => ({
              post,
              views: 410 - index * 66,
              completionRate: 0.71 - index * 0.06,
            })),
          };
        },
      },
    };
    return withNetwork(api);
  }

  /** Adds delay and the offline switch, and copies results so screens cannot change the world. */
  function withNetwork<Shape extends object>(shape: Shape): Shape {
    const wrapped = Object.entries(shape).map(([key, value]) => [
      key,
      typeof value !== 'function'
        ? withNetwork(value as object)
        : async (...args: unknown[]) => {
            if (latencyMs > 0) await new Promise((resolve) => setTimeout(resolve, latencyMs));
            if (offline) throw new ApiError('offline');
            const result: unknown = await (value as (...input: unknown[]) => unknown)(...args);
            return result === undefined ? undefined : JSON.parse(JSON.stringify(result));
          },
    ]);
    return Object.fromEntries(wrapped) as Shape;
  }

  return {
    clientFor,
    setOffline: (value) => {
      offline = value;
    },
  };
}
