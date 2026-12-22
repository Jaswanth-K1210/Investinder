# Investinder: The Plan

This is the source of truth for what Investinder is, how it behaves, and why. `implementation-plan.md` says in what order it gets built. If code, a prompt, a design file or the implementation plan disagrees with this document, this document wins. To change behaviour, change this file first, then the code.

**How to read decisions.** Section 14 is the decision log. Each entry is marked:

- **Brief**: comes straight from the original project summary.
- **Proposed**: added while writing this plan, because the summary was silent, contradicted itself, or conflicted with an outside rule. All of these were confirmed by the founders on 23 December 2026. Details are in `docs/decisions.md`.
- **Founder**: decided by the founders on 23 December 2026.

Last updated: 23 December 2026

---

## 1. What it is

Investinder is a mobile-first platform where startup founders document their journey in short updates, and investors discover them by watching who keeps showing up.

- Founders post short videos, screen recordings, metrics cards and text updates on a cadence they choose.
- A public streak shows how consistently they have kept that cadence.
- Investors scroll a full-screen vertical feed. Swipe right to express interest, swipe left to pass for now.
- When a startup accepts an investor's interest, a private chat and a meeting scheduler unlock.
- The platform's role ends at that introduction.

**Core insight:** consistency is the new pitch deck. A founder who documents 90 days of real work, including the bad weeks, gives a stronger signal than one polished deck.

**Bet we are testing:** investors will find a visible record of consistent execution useful enough to come back every week, and founders will keep posting long enough to create it. Everything in v1 exists to test this.

## 2. The problem

| Founders | Investors |
|---|---|
| Cold outreach mostly goes unanswered | One pitch meeting says little about character |
| A deck is a snapshot of one day | Deal flow is limited to warm networks |
| No way to prove consistency over time | No signal for who executes when things get hard |
| Pre-traction startups have nothing to show | Existing platforms are noisy |

## 3. Users and access

| Role | Can do | Price |
|---|---|---|
| Guest | Browse public startup profiles and posts, no login | Free |
| Startup | Post, keep a streak, accept or decline interest, chat, schedule, see own analytics | Free |
| Investor (verified) | Discover feed, follow, express interest, pass, chat, schedule | Free |
| Observer | Sector analytics, saved lists, advanced filters | $29/month |
| Analyst | Observer, plus trend reports, sector comparisons, data export | $79/month |
| Scout | Analyst, plus a Scout Signal to startups | $149/month |
| Admin | Verification, moderation, support | Internal |

Rules:

- One account has one primary role. A startup can have several team members; one is the owner.
- An investor cannot express interest until an admin has verified them. Before that they can use Discover, follow and pass.
- Startup members can post, use a shield, answer interest and chat. Only the owner changes cadence, time zone, team and integrations, or deletes the startup.
- An owner can hide the startup. It leaves public pages and the feed, existing matches continue, and the streak keeps running.
- Startup stage is Idea, Prototype, Launched or Growing. Never a funding round.
- Viewer accounts are web only, with a waitlist until billing is on. Guests can open public pages on mobile and web.
- Guests already see every public post for free, so paid tiers must sell **analysis**, never access to content.
- A Scout can send 10 Scout Signals a month, and one per startup every 30 days.
- A Scout Signal is a notification to the startup. It cannot be accepted, does not unlock chat, and is visibly different from verified investor interest.
- Everyone must be 18 or older.

**Investor verification:** real name, LinkedIn, short thesis, and at least two past investments an admin can check. Status is `unverified`, `pending`, `verified` or `rejected`. Admins record what they checked and when.

## 4. Pillar 1: Journey posts

| Format | Limits | Streak points |
|---|---|---|
| Vertical video | 15 to 90 seconds | 1 if 30 seconds or longer, otherwise 0 |
| Screen recording | 15 to 90 seconds | 1 if 30 seconds or longer, otherwise 0 |
| Metrics card | Generated from a connected source | 1 |
| Text + photo | Up to 500 characters, at least one photo | 0.5 |

- The server measures duration, with 0.25 seconds of tolerance at each limit, because phones record "30 seconds" as 29.97.
- Every post has 1 to 3 tags: `#milestone #setback #pivot #traction #team #product #finance`.
- A 15 to 29 second video can still be published. The app says **before** publishing that it will not count toward the streak.
- Before a screen recording is published, the app shows a full preview and reminds the founder to check for passwords, API keys and customer data.
- Founders can edit captions and tags, but never replace the media. Edited posts show "Edited".
- The profile shows posts in chronological order. This timeline is the living pitch deck.

### Quality gate

A post earns streak points only if it meets the duration rule, is not a duplicate, and has not been removed by moderation. Duplicates are found by comparing perceptual hashes of sampled frames with the startup's earlier posts. A flagged duplicate stays published but earns 0 points, and the founder can ask for a review. If the flag arrives after the window closed, the founder has 24 hours from the flag to use an available shield.

A metrics card always passes the duration rule. It counts as a duplicate if its values and period are identical to the previous card. The platform prepares cards; the founder always publishes them. Cards never post themselves, because an automatic post proves nothing about consistency.

### Metrics cards and trust labels

| Source | Label shown | Examples |
|---|---|---|
| Stripe, Razorpay | **Verified source** | Revenue, active subscriptions |
| GitHub | **Verified source** | Commits, merged pull requests, releases |
| Google Analytics | **Verified source** | Active users, sessions |
| Notion | **Connected** | Tasks completed, roadmap progress |
| Custom JSON endpoint | **Self-reported** | Anything |

- "Verified source" means Investinder pulled the number directly from that account at the time shown. It does **not** mean the business is healthy or the activity is genuine: people can pay themselves or push empty commits. Never write "cannot be faked" in the product or marketing.
- Notion and custom endpoints hold values the founder can type in, so they can never carry the Verified label.
- Each card stores its source, account reference, period, fetch time and values, signed by the server. A public page lets anyone check that a card has not been altered.
- The founder chooses which metrics to show. Integrations ask for read-only access with the narrowest scope available.

## 5. Pillar 2: The streak

This is the hero feature and the easiest to get subtly wrong. These rules are exact.

**Cadence.** Daily, every 3 days, weekly, or custom from 1 to 14 days. The cadence is always shown beside the streak, because 62 daily windows and 62 weekly windows are different achievements.

**Windows.** Time is split into back-to-back windows of one cadence length, in the startup's own time zone, each closing at local midnight. The first window starts on the day the first qualifying post is published.

**Keeping a window.** A window is kept when its posts total at least 1 point: one full post, or two text + photo posts. Extra points do not carry over.

**The number.** The streak is the count of consecutive kept windows. The badge reads like `🔥 62 · daily` or `🔥 12 · weekly`. The open window counts as soon as it is kept.

**Which time counts.** The server time when the upload finishes and the founder taps publish. Slow video processing never costs a founder their streak.

**Missing a window:**

1. If a shield is available, the window becomes `at risk` for 24 hours after it closes.
2. The founder can use the shield in that time. The window becomes `shielded`: the streak survives but does not go up.
3. If they do nothing, or have no shield, the window is `missed` and the streak returns to 0.
4. Posts made after the deadline count toward the new window, never the old one.
5. A window becomes `at risk` only if there is a streak of 1 or more to save. The old number stays visible while at risk.
6. If the shield is not used but the new window is already kept, the streak becomes 1.
7. After a miss, windows continue on the same schedule.

**Shields.** One per calendar month, based on the last local day of the missed window: a window for 31 January uses January's shield, although it closes at midnight as 1 February begins. Unused shields do not roll over. Lifetime use is permanently public: "Used 2 shields in 8 months".

**Changing cadence or time zone.** Takes effect at the next window. Both share one limit: at most one change every 30 days, counted from the request. The first window after a time zone change may run up to 24 hours longer, never shorter. The streak continues, and the change appears on the profile, so nobody can quietly switch to an easier cadence.

**Deleting and moderation.** Deleting a post after its window has closed does not change the streak. A post removed by moderation loses its points, and the streak is recalculated. If an appeal succeeds, the points return.

**Ironclad badge.** Permanent. Awarded when one unbroken streak covers at least 365 calendar days, with 0 shields used in that streak and a cadence of 7 days or shorter throughout. It survives later streak breaks. It is withdrawn if moderation invalidates the streak that earned it, and returns if an appeal succeeds.

**Longest streak** is also shown, so one missed week does not erase a founder's record.

**Humane by design.** Reminders go out 24 hours and 3 hours before a deadline, and can be turned off. Daily cadence gets only the 3 hour reminder, because 24 hours before is when the window opens. Quiet hours default to 22:00 to 08:00 local. Copy never shames. A broken streak shows "Longest: 62. Start again today."

## 6. Pillar 3: Discover, interest and matching

### Gestures

| Gesture | Result |
|---|---|
| Swipe up | Next reel, no signal recorded |
| Swipe right | Express interest in the startup |
| Swipe left | Pass for now, starts a cooldown |
| Tap | Pause or play |
| Tap startup name | Open profile |

Every gesture also has a visible button, for accessibility and discoverability. A right or left swipe shows a 5 second Undo before it takes effect.

### Cooldown

A pass applies to the **startup**, not just the reel, and only for that investor.

| Pass number | Hidden from Discover for |
|---|---|
| 1st | 14 days |
| 2nd | 21 days |
| 3rd | 30 days |
| 4th and later | 60 days |

- When it ends, the startup returns with its newest reel first and a "Since you last saw them" line, such as "4 new updates, streak 12 to 26".
- If there is no new post since the pass, it stays hidden until there is one.
- Passing on a followed startup hides it from Discover only. It still appears in Following.
- Startups never learn who passed. They see only totals, and "fewer than 5" until the total reaches 5.
- Expressing interest resets the pass count.

### Interest

States: `pending`, `accepted`, `declined`, `withdrawn`, `expired`.

- The startup sees the investor's verified profile and the exact reel that triggered the interest.
- An investor can have one pending interest per startup and can withdraw it.
- Pending interest expires after 30 days.
- After a decline, the investor sees "Not a fit right now" and can try again after 60 days. The startup is hidden from their Discover for those 60 days. The same applies after an unmatch.
- After withdrawal or expiry the investor can try again at once.
- Accepting creates a match, opens the chat and enables scheduling.
- Either side can unmatch, block or report at any time. Unmatching closes the chat for both.

### Chat and meetings

- One-to-one text chat with read receipts, for matches only. No file sharing in v1: it lowers the risk of deal documents moving through the platform.
- Either side proposes up to 3 time slots, and the other picks one. Both get a calendar invite.
- Alpha and beta use a meeting link that one side pastes in. Zoom creates the link automatically by public launch.

### Feed ranking v1

Simple, explainable and tunable without an app release:

```
score = 0.35 freshness + 0.25 consistency + 0.20 thesis match
      + 0.10 completion rate + 0.10 random exploration
```

- **Consistency** uses calendar days covered by the current streak, on a log scale capped at 365, so weekly posters are not punished against daily ones.
- All four post formats appear, full screen. For photos and metrics cards, 3 seconds on screen counts as completed.
- One in five slots is reserved for startups less than 30 days old, counted from their first published post. Without this, long streaks crowd out every newcomer.
- Never show the same startup twice within 10 reels.
- Excluded: startups in cooldown, matched, with pending interest, declined or unmatched in the last 60 days, hidden, blocked, or under moderation. A post waiting for moderation review is also excluded.
- Money raised, valuation and payment never affect ranking.

## 7. Screens

**Investor tabs**

1. **Discover**: one startup per screen, with streak badge, tags, caption, interest and pass buttons.
2. **Following**: reels from followed startups, newest first.
3. **Matches**: active chats, pending interest, and a cooldown list with progress bars.
4. **Profile**: bio, thesis, verified investment history, settings.

**Startup tabs**

1. **Profile**: company details, streak panel (large number, cadence, heatmap, shields used, longest streak), stats, timeline.
2. **Post**: bottom sheet with format picker, tags, and "counts toward today's window" status.
3. **Matches**: interest cards showing the reel and investor profile, then active chats.
4. **Analytics**: views, completion rate, follows, funnel from view to match, top reels.

**Shared:** onboarding, sign-in, startup public profile, chat, meeting scheduler, notifications, settings, report and block, delete account.

**Web:** public profile and post pages (shareable, indexable), investor app for desktop, viewer analytics, admin console.

Every screen needs loading, empty, error and offline states.

## 8. Design language

- Light mode only in v1. White background, one accent: `#FF2D55`.
- No cards or boxes. Metrics cards and interest cards are cards in name only. Hairline dividers, whitespace and typography carry hierarchy. Reference point: X meets Apple Notes.
- The reel is the exception: full-bleed video, white text over a bottom gradient.
- The streak number is the largest type on the startup profile.
- `#FF2D55` on white has a contrast ratio of roughly 3.6:1. That passes for large text and icons, not body text. Use near-black for body text.
- Touch targets at least 44 by 44 pt. Support dynamic type, VoiceOver and TalkBack, reduced motion, and captions on video.
- Reference device: iPhone 13. Android is a first-class target, tested on a mid-range phone.

**Voice:** plain, direct, warm. No hype, no guilt.

## 9. Legal position and guardrails

> This section is a product constraint, not legal advice. A securities lawyer must review it before the closed alpha invites real investors.

**Intended position:** a discovery and storytelling platform. Investinder does not solicit investment for startups, process transactions, hold funds, give investment advice, or guarantee outcomes.

**Why a disclaimer is not enough.** This is the largest risk in the project. SEBI has publicly warned that electronic platforms facilitating fundraising are not authorised under securities law, and described platforms open to all registered investors as contravening the Securities Contracts and Companies Acts ([Inc42 coverage](https://inc42.com/buzz/sebi-warning-crowdfunding)). It repeated its warning about unauthorised platforms dealing in unlisted public company securities in June 2026 ([Taxmann](https://www.taxmann.com/post/blog/sebi-warns-investors-against-trading-unlisted-securities-on-unauthorised-platforms)). Investinder does neither by design, but regulators look at what a product does, not what it calls itself. A product that matches startups with investors must be reviewed on its behaviour.

**Hard rules for the product:**

1. No field, tag, filter or card for round size, valuation, equity offered, minimum cheque or "currently raising".
2. No payments, commitments, term sheets, escrow or document signing between users.
3. No success fee, commission, or price linked to whether a deal happens. Ever.
4. No recommendation language: not "top pick", "good investment" or "AI score".
5. Posts that solicit investment are flagged for review. While flagged they are hidden from Discover, stay on the profile and keep their points. Founders are told why at onboarding.
6. This text appears on every startup profile: "Content is for informational purposes only. Investinder does not facilitate investment transactions. This is not an offer of securities."
7. Every change to copy about investors, interest or matching is checked against this section.

**Words we use:** discover, follow, express interest, connect, introduction, journey.
**Words we do not use in the product, store listing or marketing:** invest now, deal, deal flow, raise, returns, offer, opportunity to invest. The exact disclaimer in rule 6 and the legal pages are exempt.

**Until the lawyer has answered:** sign-up is limited to India by configuration, and in production registration and the investor feed start switched off.

"TikTok meets Tinder for startup investing" is fine as private shorthand. Keep it out of public copy: it borrows two trademarks and describes the product as an investing platform.

**Questions for the lawyer:**

1. Does interest plus acceptance plus chat count as facilitating a private placement or fundraising in India?
2. Does showing startup traction publicly, with investors present, risk being treated as a public offer by the startup?
3. Must investor accounts be limited to a defined class, such as accredited or registered angels?
4. Does the paid Scout Signal change the analysis, in India or as finder or broker activity in the US?
5. Should US users be blocked until US advice is in place?
6. What must the terms of service require from founders about truthful statements?

### Privacy

- The DPDP Rules were notified in November 2025, with most operating obligations due by 13 May 2027 ([Bar and Bench](https://www.barandbench.com/law-firms/view-point/meity-notifies-final-digital-personal-data-protection-rules-2025)). Build for them from day one: clear consent notices, access, correction, erasure, breach process, retention limits.
- Data for Indian users lives in AWS Mumbai (`ap-south-1`). This is a sound choice for speed and trust, but hosting in India does not by itself make us compliant. The rules generally allow transfers abroad, subject to government restrictions.
- The 18+ check asks for the birth date and stores only the result and the time.
- Account deletion removes personal data, media and the user's messages at once. Backups expire in 30 days. If the owner leaves, the startup is deleted unless ownership was transferred first. Safety and audit records stay 1 year without names.
- Raw view events are kept 90 days, then daily totals only.
- Account deletion works inside the app. Integration tokens are encrypted and revoked on disconnect.
- Analytics sold to viewers are aggregated. Never show a group smaller than 5 startups, and never expose private metrics, chats, interests or passes.

### App store rules that shape the product

From [Apple's review guidelines](https://developer.apple.com/app-store/review/guidelines/):

- User content needs filtering, reporting, blocking and published contact details (1.2). These ship **before** the alpha.
- Offering Google or LinkedIn login means also offering a privacy-preserving option (4.8). We add Sign in with Apple.
- Account deletion must be available in the app (5.1.1).
- Digital subscriptions used in the iOS app need in-app purchase (3.1.1). So viewer tiers are **web only** in v1, and the mobile app neither includes nor mentions them.

## 10. Business model

**v1:** viewer subscriptions only: Observer $29, Analyst $79, Scout $149 per month. Startups and investors are free, because a marketplace needs both sides with as little friction as possible.

**Reality check.** Viewer analytics are only worth paying for once there is enough data. With 30 startups there are no meaningful sector trends. So billing is built after beta, and only if the Section 12 gate is met. Until then the project runs on founder time and a capped infrastructure budget. Video storage and delivery will be the main running cost: set billing alerts on day one.

**Later:** white-label portfolio monitoring for VC firms ($5,000 to $20,000/month) and aggregate data products. Both need separate legal review.

## 11. Technology

| Layer | Choice | Notes |
|---|---|---|
| Mobile | React Native + Expo | SDK 58 is the current stable release and SDK 59 is in beta. Pin the stable SDK at project start |
| Web | Next.js 16 | The brief said 14, which is [no longer supported](https://nextjs.org/support-policy) |
| API | Node.js + Fastify, TypeScript | REST, with schemas shared through Zod |
| Database | PostgreSQL + Prisma | Source of truth for everything |
| Cache and jobs | Redis + BullMQ | Streak deadlines, transcoding, notifications |
| Video | S3 + CloudFront + MediaConvert | HLS output. FFmpeg only for checks, thumbnails and frame hashes |
| Realtime | Socket.io with Redis adapter | Chat and live notifications |
| Push | Firebase Cloud Messaging | |
| Auth | Google, LinkedIn, Apple, email code | Short-lived JWT plus rotating refresh tokens |
| Viewer billing | Behind a provider interface | Choose Stripe or Razorpay when billing is built, based on what the company account supports |
| Hosting | AWS `ap-south-1` | |

**Sharing code.** The API client, types, validation, state and business rules are shared. Screens are written separately for mobile and web. The brief's 95% figure is not a target: forcing shared UI would make both apps worse.

**Principles**

- Streak, cooldown and matching rules are pure functions in one shared package, tested without a database.
- The server decides everything that matters. The app only displays it.
- All times are stored in UTC, with the startup's time zone kept beside them.
- Anything retried must be safe to run twice.

### Core data model

| Entity | Key fields |
|---|---|
| User | id, email, name, role, status, birth-date check, created |
| AuthIdentity | user, provider, provider id |
| Startup | id, slug, name, one-liner, sector, stage, city, time zone, status |
| StartupMember | startup, user, role |
| InvestorProfile | user, thesis, sectors, stages, verification status, reviewer, notes |
| PastInvestment | investor, company, year, evidence link, checked |
| Post | id, startup, format, caption, tags, status, points, published at, edited at, removed at |
| MediaAsset | post, storage key, duration, status, playback URL, thumbnail, hashes |
| CadenceChange | startup, days, time zone, effective from |
| StreakWindow | startup, index, opens at, closes at, status, points |
| ShieldUse | startup, window, month (unique per startup and month) |
| Badge | startup, type, awarded at |
| Integration | startup, provider, encrypted token, scopes, status |
| MetricsCard | post, provider, trust label, period, values, fetched at, signature |
| Follow | user, startup |
| Pass | investor, startup, count, last passed at, hidden until |
| Interest | investor, startup, trigger post, status, timestamps |
| Match | interest, investor, startup, status |
| Message | match, sender, body, sent at, read at |
| Meeting | match, slots, chosen slot, link, status |
| ViewEvent | viewer, post, watch time, completed, source |
| Report, Block, ModerationAction | who, target, reason, outcome |
| Subscription | user, tier, provider ids, status |
| Notification, DeviceToken, AuditLog | supporting records |

`StreakWindow` rows can always be rebuilt from posts, cadence changes and shield uses.

### Quality targets

| Area | Target |
|---|---|
| Feed video start on 4G | Under 1 second for 75% of plays |
| Feed scrolling on iPhone 13 | 60 fps, no blank frames between reels |
| API response, 95th percentile | Under 300 ms, excluding uploads |
| Published post ready to watch | Under 2 minutes for 95% of posts |
| Crash-free sessions | At least 99.5% |
| Streak errors | Zero. A wrongly broken streak is a top-severity bug |

## 12. Go to market

**Hyderabad first**, through T-Hub and local networks. A small dense network beats a thin national one.

| Stage | Who | Move on only when (proposed thresholds) |
|---|---|---|
| Prototype | 5 founders, 5 investors in guided sessions | At least 4 of 5 in each group understand streak and swipe without explanation, and legal review is done |
| Closed alpha | 20 to 30 startups from one T-Hub cohort, then 15 to 20 verified angels | After 30 days, 60% of founders still keep their cadence; half the investors return weekly; at least 10 accepted interests |
| Referral beta | Startups invite founders, investors invite angels | 100 active startups, 40 weekly active investors, and accepted interests growing for 4 weeks |
| Public launch | Open registration, press | Viewer billing only after 200 active startups and 10 signed-up viewers who say they would pay |
| Expansion | Bengaluru, Mumbai, Delhi through accelerators | Hyderabad holds without manual effort |

**If the alpha misses its gate, stop building and talk to users.** If founders stop posting, the bet is wrong or the cadence is too demanding. If investors do not return, the signal is not useful. More features fix neither.

**Cold start:** founders post for 30 days before investors see the feed, so nobody opens an empty app. The first angels are onboarded personally.

**Cohort offer:** a permanent Founding Startup badge and hands-on help with first posts. The brief offered "free Pro access", but no startup Pro tier exists.

**Growth loop:** a weekly "top streaks" LinkedIn post, with permission from each founder, linking to public profiles.

### Metrics

- **North star:** accepted interests per week.
- **Founder health:** share of startups that kept their latest window.
- **Investor health:** weekly returning investors, and reels watched per session.
- **Marketplace health:** interest acceptance rate, and time to first interest.
- **Guardrails:** reports per 1,000 posts, share of posts under 30 seconds, notification opt-outs.

## 13. Competition, moat and risks

**Nearest alternatives in the brief:** Cherub (swipe on static profiles), AngelList (profiles and tools), Atmosphere (pre-product), and general social networks. The brief's figures for Cherub and Atmosphere have not been checked for this plan. Verify them before any pitch.

**Potential moat:** accumulated journey history, streaks founders do not want to abandon, verified investors, and integrations. None of it exists on launch day. The early advantage is focus and speed in one city.

| Risk | Likelihood | Impact | Response |
|---|---|---|---|
| Regulator treats matching as facilitating fundraising | Medium | Fatal | Section 9 rules, lawyer before alpha |
| Founders stop posting | High | Fatal | Flexible cadence, quick posting, alpha gate |
| Too few investors | High | High | Hand-recruit, delay their entry until content exists |
| Streak rewards activity, not progress | High | High | Tags, metrics cards, quality gate; test whether streak predicts interest |
| Fake investors harvesting startup data | Medium | High | Manual verification, blocking, reports |
| Leaked secrets or confidential data in posts | Medium | High | Preview, reminder, quick removal |
| Video costs outrun budget | Medium | Medium | 90 second cap, capped quality, alerts |
| Name or tagline draws a trademark complaint | Medium | Medium | Trademark search before buying domains and handles |
| Harassment in chat | Medium | High | Matches only, block and report, fast response |

## 14. Decision log

| ID | Decision | Source | Why |
|---|---|---|---|
| D1 | Consistency is the core signal; streak is the hero element | Brief | |
| D2 | Startups and investors free; viewers pay | Brief | |
| D3 | Cooldowns of 14, 21, 30 and 60 days | Brief | |
| D4 | One shield a month, usage always public | Brief | |
| D5 | Videos of 15 to 29 seconds can be posted but earn no points | Proposed, confirmed | Brief allows 15 seconds, yet its quality gate needs 30 |
| D6 | A window needs 1 point; text + photo is worth 0.5 | Proposed, confirmed | Makes "half a streak point" precise |
| D7 | Streak counts windows and always shows cadence | Proposed, confirmed | 62 daily and 62 weekly are not equal |
| D8 | Ironclad covers 365 calendar days, with cadence of 7 days or shorter | Proposed, confirmed | "365 consecutive days" did not fit non-daily cadences |
| D9 | 24 hour shield period; shields do not roll over | Proposed, confirmed | Brief set no time limit |
| D10 | Metrics cards need a founder to publish, and identical cards do not count | Proposed, confirmed | Otherwise a streak could run itself |
| D11 | Notion is "Connected" and custom JSON is "Self-reported" | Proposed, confirmed | Founders control those values |
| D12 | Add Razorpay as a metrics source | Proposed, confirmed | Likely common among Indian startups; confirm with the cohort |
| D13 | Next.js 16 instead of 14 | Proposed, confirmed | 14 is out of support |
| D14 | Add Sign in with Apple and email code | Proposed, confirmed | App Store rule 4.8 |
| D15 | Viewer tiers on web only | Proposed, confirmed | Avoids in-app purchase in v1 |
| D16 | Moderation, reporting and blocking before alpha | Proposed, confirmed | App Store rule 1.2, and user safety |
| D17 | No fundraising fields anywhere | Proposed, confirmed | Section 9 |
| D18 | Founding Startup badge replaces "free Pro" | Proposed, confirmed | No Pro tier exists |
| D19 | One in five feed slots for new startups | Proposed, confirmed | Stops long streaks crowding out newcomers |
| D20 | No AI insights in v1 | Proposed, confirmed | Too little data; also risks looking like advice |
| D21 | Billing built only after the beta gate. It is built in test mode and stays switched off | Proposed, confirmed | Nothing worth selling before then |
| D22 | A shield belongs to the month of the window's last local day | Founder | The closing instant of a 31 January window is in February |
| D23 | At risk needs a streak to save; windows keep their schedule after a miss | Founder | Avoids wasting shields |
| D24 | Cadence and time zone share one 30 day limit | Founder | Stops switching between the two |
| D25 | No 24 hour reminder for daily cadence | Founder | It would fire as the window opens |
| D26 | 0.25 second duration tolerance | Founder | Phones record slightly short |
| D27 | Stages are Idea, Prototype, Launched, Growing | Founder | Funding rounds break section 9 |
| D28 | 60 day block after decline or unmatch | Founder | Respects a no |
| D29 | Pass totals under 5 are not shown exactly | Founder | Small totals reveal who passed |
| D30 | India only, with registration and investor feed off in production | Founder | No legal review yet |

## 15. Not in v1

Dark mode, AI insights or scoring, file sharing in chat, group chat, public comments, video calls inside the app, in-app purchases, white-label, languages other than English, investor-to-investor features, and anything that touches money moving between users.

## 16. Actions for the founders

These cannot be delegated to Claude Code.

1. ~~Confirm or overrule every **Proposed** decision.~~ Done 23 December 2026.
2. Book a securities lawyer with experience of SEBI and startup fundraising.
3. Run a trademark search, then register the domain and handles.
4. Open the T-Hub cohort conversation.
5. Set up company accounts: Apple Developer, Google Play, AWS with billing alerts, Firebase, Google, LinkedIn.
6. Ask 10 founders which payment and analytics tools they really use, before integrations are built.

---

*Investinder is built by Jaswanth Koppisetty, Co-founder, Kriaa Systems, Hyderabad.*
