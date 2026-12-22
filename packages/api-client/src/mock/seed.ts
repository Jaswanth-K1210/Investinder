import type {
  Badge,
  InvestorProfile,
  MetricsCard,
  Post,
  PostFormat,
  Sector,
  Stage,
  StreakPanel,
  StreakWindowView,
  Tag,
  WindowStatus,
} from '@investinder/contracts';
import { trustLabelOf } from '@investinder/contracts';

const DAY = 86_400_000;
/** Every fictional startup is in India, which has no daylight saving. The real engine handles that. */
const IST = 5.5 * 3_600_000;

export const mockId = (kind: number, n: number): string =>
  `${String(kind).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;

export interface SeedStartup {
  id: string;
  slug: string;
  name: string;
  oneLiner: string;
  about: string;
  sector: Sector;
  stage: Stage;
  city: string;
  joinedAt: Date;
  followers: number;
  badges: Badge[];
  panel: StreakPanel;
}

interface Plan {
  name: string;
  oneLiner: string;
  about: string;
  sector: Sector;
  stage: Stage;
  city: string;
  cadence: number;
  /** Past windows, oldest first: k kept, s shielded, m missed. */
  history: string;
  openKept: boolean;
  atRisk?: boolean;
  badges?: Badge[];
  longest?: number;
}

const k = (count: number): string => 'k'.repeat(count);

/** Invented companies. Any likeness to a real one is accidental. */
const PLANS: Plan[] = [
  {
    name: 'Tiffinloop',
    oneLiner: 'Reusable lunch boxes for office kitchens',
    about: 'We collect, wash and return steel lunch boxes for canteens in Hyderabad.',
    sector: 'climate',
    stage: 'launched',
    city: 'Hyderabad',
    cadence: 1,
    history: k(61),
    openKept: true,
    badges: ['founding_startup'],
  },
  {
    name: 'Kisan Kosh',
    oneLiner: 'Soil records small farms can actually use',
    about: 'A field notebook that turns soil tests into a season plan, in plain language.',
    sector: 'agritech',
    stage: 'growing',
    city: 'Warangal',
    cadence: 1,
    history: k(379),
    openKept: true,
    badges: ['ironclad'],
  },
  {
    name: 'Ledgerleaf',
    oneLiner: 'Bookkeeping for one-person shops',
    about: 'Photograph the bill, and the day is closed. Built with 40 kirana owners.',
    sector: 'fintech',
    stage: 'launched',
    city: 'Hyderabad',
    cadence: 7,
    history: k(11),
    openKept: true,
  },
  {
    name: 'Nadi Labs',
    oneLiner: 'A wrist sensor that spots irregular pulse early',
    about: 'Hardware and software for primary clinics. Two pilots running.',
    sector: 'healthtech',
    stage: 'prototype',
    city: 'Bengaluru',
    cadence: 3,
    history: `${k(14)}s${k(9)}s${k(6)}`,
    openKept: false,
  },
  {
    name: 'Papertrail',
    oneLiner: 'Lab notebooks for school science',
    about: 'Students document experiments, teachers see the thinking behind them.',
    sector: 'edtech',
    stage: 'launched',
    city: 'Pune',
    cadence: 1,
    history: `${k(62)}m`,
    openKept: false,
    longest: 62,
  },
  {
    name: 'Dockside',
    oneLiner: 'Slot booking for warehouse loading bays',
    about: 'Drivers wait less, and bays stay busy. Live in three warehouses.',
    sector: 'logistics',
    stage: 'growing',
    city: 'Chennai',
    cadence: 2,
    history: `${k(20)}m${k(18)}`,
    openKept: true,
  },
  {
    name: 'Moss & Mortar',
    oneLiner: 'Low-carbon bricks from quarry dust',
    about: 'We test every batch in public, including the ones that crack.',
    sector: 'climate',
    stage: 'prototype',
    city: 'Hyderabad',
    cadence: 1,
    history: '',
    openKept: true,
  },
  {
    name: 'Quietdesk',
    oneLiner: 'Support inbox for tiny software teams',
    about: 'Two people, one inbox, no tickets.',
    sector: 'saas',
    stage: 'launched',
    city: 'Remote',
    cadence: 7,
    history: k(29),
    openKept: false,
    atRisk: true,
  },
  {
    name: 'Second Shelf',
    oneLiner: 'Used textbooks, matched by syllabus',
    about: 'Seniors sell to juniors in the same college. Started in one hostel.',
    sector: 'consumer',
    stage: 'launched',
    city: 'Hyderabad',
    cadence: 3,
    history: k(4),
    openKept: true,
  },
  {
    name: 'Vaani',
    oneLiner: 'Voice notes that become shop orders',
    about: 'Speak the order in Telugu or Hindi, and the supplier gets a clean list.',
    sector: 'deeptech',
    stage: 'prototype',
    city: 'Vijayawada',
    cadence: 1,
    history: `${k(9)}m${k(3)}m${k(15)}`,
    openKept: false,
  },
  {
    name: 'Frame Nine',
    oneLiner: 'Editing tools for local news crews',
    about: 'Cut, caption and send from the phone before the van leaves.',
    sector: 'media',
    stage: 'growing',
    city: 'Mumbai',
    cadence: 14,
    history: k(17),
    openKept: false,
  },
  {
    name: 'Coldroom Co-op',
    oneLiner: 'Shared cold storage for flower growers',
    about: 'Growers book a shelf by the hour. Solar during the day.',
    sector: 'agritech',
    stage: 'idea',
    city: 'Hyderabad',
    cadence: 7,
    history: `kks${k(4)}`,
    openKept: true,
  },
];

const STATUS: Record<string, WindowStatus> = { k: 'kept', s: 'shielded', m: 'missed' };

function buildPanel(plan: Plan, now: Date): StreakPanel {
  const length = plan.cadence * DAY;
  const localDay = Math.floor((now.getTime() + IST) / DAY) * DAY;
  // The open window started a little while ago, so progress looks natural.
  const openStart = localDay - Math.min(plan.cadence - 1, 2) * DAY;
  const states: { status: WindowStatus; points: number }[] = [...plan.history].map((letter) => ({
    status: STATUS[letter]!,
    points: letter === 'k' ? 1 : 0,
  }));
  if (plan.atRisk) states.push({ status: 'at_risk', points: 0 });
  states.push({ status: plan.openKept ? 'kept' : 'open', points: plan.openKept ? 1 : 0 });

  const day = (ms: number): string => new Date(ms).toISOString().slice(0, 10);
  const windows: StreakWindowView[] = states.map((state, index) => {
    const start = openStart - (states.length - 1 - index) * length;
    return {
      index,
      firstDay: day(start),
      lastDay: day(start + length - DAY),
      opensAt: new Date(start - IST).toISOString(),
      closesAt: new Date(start + length - IST).toISOString(),
      ...state,
    };
  });
  let current = 0;
  let longest = 0;
  for (const { status } of windows) {
    if (status === 'kept') current += 1;
    if (status === 'missed') current = 0;
    longest = Math.max(longest, current);
  }
  return {
    current,
    longest: Math.max(longest, plan.longest ?? 0),
    cadenceDays: plan.cadence,
    atRisk: plan.atRisk ?? false,
    timeZone: 'Asia/Kolkata',
    shieldsUsed: [...plan.history].filter((letter) => letter === 's').length,
    monthsActive: Math.max(1, Math.ceil((states.length * plan.cadence) / 30)),
    badges: plan.badges ?? [],
    openWindow: windows.at(-1) ?? null,
    windows: windows.slice(-120),
    cadenceChanges: [],
  };
}

/** The newest update of each startup, in the same order, so the feed does not repeat itself. */
const LATEST = [
  'We washed 1,100 boxes this week. Eleven came back dented, so the lids are changing.',
  'Day one of soil tests in the new village. Two farmers argued with the results, and one was right.',
  'We called every shop that stopped using us. Three picked up, and all three said the same thing.',
  'The sensor lost signal whenever a nurse wore gloves. Here is the fix we are trying.',
  'We went quiet for two days and lost our streak. This is what went wrong.',
  'A driver waited nine minutes today. Last month the same bay took fifty.',
  'Batch 31 cracked. We filmed the whole test anyway.',
  'We removed four settings and nobody has asked for them back.',
  'Forty books moved between two hostels in one evening. Counting them took longer.',
  'It heard "two dozen" as "to Dawson". Fixing numbers in Telugu came first.',
  'A news crew cut their story in the van today. We watched and took notes.',
  'The first solar-only day in the cold room. It held four degrees until sunset.',
];

const CAPTIONS: { format: PostFormat; caption: string; tags: Tag[] }[] = [
  {
    format: 'video',
    caption: 'First week with the new process. Slower than we hoped, and we know why.',
    tags: ['product'],
  },
  { format: 'metrics_card', caption: 'What the last seven days looked like.', tags: ['traction'] },
  {
    format: 'video',
    caption: 'A customer cancelled. Here is what they told us.',
    tags: ['setback', 'product'],
  },
  {
    format: 'text_photo',
    caption: 'Our first full-time hire started today. The desk is borrowed, the welcome is not.',
    tags: ['team'],
  },
  {
    format: 'screen_recording',
    caption: 'Walking through the flow we rebuilt on Sunday.',
    tags: ['product', 'milestone'],
  },
];

function metricsFor(index: number, at: Date): MetricsCard {
  const provider = (['razorpay', 'github', 'notion', 'custom'] as const)[index % 4]!;
  const values: MetricsCard['values'] =
    provider === 'razorpay'
      ? [
          { key: 'revenue', label: 'Revenue', value: 48_200 + index * 3_150, currency: 'INR' },
          {
            key: 'subscriptions',
            label: 'Active subscriptions',
            value: 31 + index * 4,
            currency: null,
          },
        ]
      : provider === 'github'
        ? [
            { key: 'commits', label: 'Commits', value: 64 + index, currency: null },
            { key: 'merged', label: 'Merged pull requests', value: 11 + index, currency: null },
          ]
        : [{ key: 'tasks', label: 'Tasks completed', value: 17 + index, currency: null }];
  return {
    provider,
    trustLabel: trustLabelOf[provider],
    periodStart: new Date(at.getTime() - 7 * DAY).toISOString(),
    periodEnd: at.toISOString(),
    fetchedAt: at.toISOString(),
    values,
  };
}

export const CLIP_COUNT = 6;
export const PHOTO_COUNT = 3;

function buildPosts(startup: SeedStartup, index: number, plan: Plan, now: Date): Post[] {
  return CAPTIONS.map((template, n) => {
    // Newest first. The newest post is inside the open window only if that window is kept.
    const gap = plan.cadence * DAY;
    const newest = plan.openKept ? 20 * 60_000 * (index + 1) : gap + DAY * (plan.atRisk ? 1 : 0.5);
    const at = new Date(now.getTime() - newest - n * gap);
    const timed = template.format === 'video' || template.format === 'screen_recording';
    const number = index * CAPTIONS.length + n;
    return {
      id: mockId(2, number + 1),
      startupId: startup.id,
      format: template.format,
      caption: n === 0 ? LATEST[index % LATEST.length]! : template.caption,
      tags: template.tags,
      status: 'published',
      points: template.format === 'text_photo' ? 0.5 : 1,
      media:
        template.format === 'metrics_card'
          ? null
          : {
              playbackUrl: timed ? `mock:clip/${number % CLIP_COUNT}` : null,
              thumbnailUrl: `mock:photo/${number % PHOTO_COUNT}`,
              durationSeconds: timed ? 32 : null,
              width: 360,
              height: 640,
            },
      metrics: template.format === 'metrics_card' ? metricsFor(index, at) : null,
      publishedAt: at.toISOString(),
      editedAt: n === 3 && index % 3 === 0 ? new Date(at.getTime() + 600_000).toISOString() : null,
      photos: template.format === 'text_photo' ? [`mock:photo/${index % 3}`] : [],
      failure: null,
      duplicate: false,
    };
  });
}

const INVESTORS: Pick<
  InvestorProfile,
  'name' | 'bio' | 'thesis' | 'sectors' | 'stages' | 'verification'
>[] = [
  {
    name: 'Meera Rao',
    bio: 'Built a logistics company for nine years. Now backing people who do unglamorous work well.',
    thesis: 'Everyday infrastructure for small businesses in South India.',
    sectors: ['climate', 'logistics', 'fintech'],
    stages: ['prototype', 'launched'],
    verification: 'verified',
  },
  {
    name: 'Arjun Sethi',
    bio: 'Former clinic operator.',
    thesis: 'Tools that make primary care faster.',
    sectors: ['healthtech'],
    stages: ['prototype'],
    verification: 'verified',
  },
  {
    name: 'Leela Thomas',
    bio: 'Teacher, then product lead, now angel.',
    thesis: 'Learning products teachers ask for.',
    sectors: ['edtech', 'consumer'],
    stages: ['idea', 'prototype', 'launched'],
    verification: 'verified',
  },
  {
    name: 'Kabir Nair',
    bio: 'New to angel investing.',
    thesis: 'Software for tiny teams.',
    sectors: ['saas'],
    stages: ['launched'],
    verification: 'pending',
  },
];

export interface Seed {
  startups: SeedStartup[];
  posts: Post[];
  investors: InvestorProfile[];
}

export function createSeed(now: Date): Seed {
  const startups: SeedStartup[] = [];
  const posts: Post[] = [];
  PLANS.forEach((plan, index) => {
    const panel = buildPanel(plan, now);
    const startup: SeedStartup = {
      id: mockId(1, index + 1),
      slug: plan.name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      name: plan.name,
      oneLiner: plan.oneLiner,
      about: plan.about,
      sector: plan.sector,
      stage: plan.stage,
      city: plan.city,
      joinedAt: new Date(now.getTime() - (plan.history.length + 1) * plan.cadence * DAY),
      followers: 12 + ((index * 37) % 140),
      badges: plan.badges ?? [],
      panel,
    };
    startups.push(startup);
    posts.push(...buildPosts(startup, index, plan, now));
  });
  const investors = INVESTORS.map((investor, index): InvestorProfile => {
    return {
      id: mockId(3, index + 1),
      ...investor,
      linkedinUrl: null,
      pastInvestments: [
        {
          id: mockId(4, index * 2 + 1),
          company: `Sample Works ${index * 2 + 1}`,
          year: 2021,
          checked: investor.verification === 'verified',
        },
        {
          id: mockId(4, index * 2 + 2),
          company: `Sample Works ${index * 2 + 2}`,
          year: 2023,
          checked: investor.verification === 'verified',
        },
      ],
      joinedAt: new Date(now.getTime() - (index + 2) * 30 * DAY).toISOString(),
    };
  });
  return { startups, posts, investors };
}
