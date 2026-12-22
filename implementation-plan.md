# Investinder: Implementation Plan

The phase-by-phase build plan for Claude Code. `plan.md` defines **what** to build and always wins. This file defines **in what order**, and how to know each phase is done.

## How to use this file

1. Run one phase at a time, each on its own branch and in a fresh Claude Code session.
2. Start in plan mode with the phase's kickoff prompt. Review the plan, then let it build.
3. Check the "Done when" list yourself, on a real phone where it says so.
4. Merge, tick the phase in the tracker, and move on.
5. **Stop at every gate.** Gates need people, not code.

Large phases are split into steps such as 3A and 3B. Use one session per step if the context gets long.

### Tracker

- [ ] Phase 0: Foundations
- [ ] Phase 1: Clickable prototype on mock data
- [ ] **Gate A: user sessions and legal review**
- [ ] Phase 2: Backend core, accounts and profiles
- [ ] Phase 3: Posts and video
- [ ] Phase 4: Streak engine
- [ ] Phase 5: Discover, follow, pass and interest
- [ ] Phase 6: Matches, chat, meetings and notifications
- [ ] Phase 7: Trust, safety, admin and privacy
- [ ] **Gate B: closed alpha**
- [ ] Phase 8: Metrics cards
- [ ] Phase 9: Web app, public pages and startup analytics
- [ ] **Gate C: referral beta**
- [ ] Phase 10: Launch hardening
- [ ] **Gate D: public launch**
- [ ] Phase 11: Viewer tiers and billing

### What each phase depends on

```
0 -> 1 -> Gate A -> 2 -> 3 -> 4 -> 5 -> 6 -> 7 -> Gate B
Gate B -> 8 -> 9 -> Gate C -> 10 -> Gate D -> 11
```

Phases 8 and 9 can run in parallel if two people are building.

---

## Standing rules for Claude Code

Phase 0 puts these into `CLAUDE.md` so every session loads them.

```markdown
# Investinder

Read plan.md before any product work. It is the source of truth.
Read only the current phase in implementation-plan.md.

## Rules
- If plan.md is silent or contradictory, stop and ask. Do not invent behaviour.
- Build only what the current phase lists. Note other ideas in docs/later.md.
- Streak, cooldown, interest and ranking rules live in packages/core as pure
  functions. No database, network or system clock inside them: pass `now` in.
- The server enforces every rule. The client only displays results.
- Validate all input with the Zod schemas in packages/contracts.
- Store times in UTC. Use the startup's time zone for windows.
- Jobs and webhooks must be safe to run twice.
- Never add fields or copy about round size, valuation, equity or "raising".
  See plan.md section 9 for allowed and banned words.
- Never commit secrets or log tokens, messages or personal data.
- No body text in #FF2D55. No cards or boxes outside the reel.
- Do not change a test to make it pass unless the rule in plan.md changed.

## Before saying a task is done
Run: pnpm lint && pnpm typecheck && pnpm test
Report what you ran, what failed, and what you could not verify.
```

**Definition of done, for every phase**

- Lint, type checks and tests pass locally and in CI.
- New endpoints have tests for success, bad input, not signed in, and wrong user.
- New screens have loading, empty, error and offline states.
- Database changes ship as a migration.
- `.env.example` and the README are up to date.

## Repository layout

```
investinder/
  apps/
    mobile/        Expo app (iOS and Android)
    web/           Next.js: public pages, investor app, viewer app, admin
    api/           Fastify REST API and Socket.io
    worker/        BullMQ jobs
  packages/
    core/          Pure rules: streak, cooldown, interest, ranking
    contracts/     Zod schemas and types shared by all apps
    api-client/    Typed client, with real and mock versions
    db/            Prisma schema, migrations, seed
    tokens/        Colours, type scale, spacing
    config/        Shared TypeScript, ESLint and Prettier settings
  infra/           Docker Compose for local use, cloud definitions later
  docs/            later.md, runbooks, architecture decisions
  plan.md
  implementation-plan.md
  CLAUDE.md
```

Tools: pnpm workspaces, Turborepo, TypeScript strict mode, Vitest, Maestro for mobile flows, Playwright for web.

---

## Phase 0: Foundations

**Goal:** an empty but working monorepo where every app starts and CI is green.

**Needed from you:** Node LTS, pnpm, Docker, and a phone or simulator.

**Build**

1. Monorepo with the layout above.
2. Expo app on the current **stable** SDK, with Expo Router. Next.js 16 app. Fastify app with `GET /health`. Worker that runs one sample job. Check versions in the official docs, then pin them.
3. Docker Compose for PostgreSQL, Redis and an S3-compatible store.
4. `packages/tokens` from plan.md section 8.
5. `CLAUDE.md` with the standing rules, `.env.example`, and a README with setup steps.
6. GitHub Actions running lint, type checks and tests on every pull request.
7. Secret scanning in CI.

**Done when**

- [ ] A fresh clone runs using only the README.
- [ ] The mobile app opens on a phone and shows the API health status.
- [ ] CI passes, and fails when a type error is introduced.

**Kickoff prompt**

```
Read plan.md sections 8 and 11, and Phase 0 of implementation-plan.md.
Set up the monorepo exactly as laid out. Check the current stable versions of
Expo and Next.js in their official docs before installing, and pin them.
Do not build any product features. Show me your plan first.
```

---

## Phase 1: Clickable prototype on mock data

**Goal:** the whole experience, in someone's hand, with no backend. This tests the idea cheaply.

**Build**

*1A: mock layer*

1. Zod contracts for startups, posts, streaks, investors, interests, matches and messages.
2. An `api-client` interface with a mock version. Screens call only this interface, so Phase 2 onward swaps in the real one without rewriting screens.
3. Fictional seed data: 12 startups, 60 posts, 4 investors, with varied streaks including broken, shielded, brand new and Ironclad. Use invented names and licence-free or self-recorded clips.

*1B: investor flow*

4. Discover: full-screen vertical feed with preloading of the next 2 reels; swipe up, right and left; buttons for each action; 5 second Undo.
5. Following, Matches with cooldown progress bars, chat, Profile.

*1C: startup flow*

6. Profile with streak panel: large number, cadence, heatmap, shields used, longest streak.
7. Post sheet for all four formats. Mock publishing is enough.
8. Matches with interest cards, accept and decline. Basic Analytics.
9. A hidden switch between investor and startup views, for demos.

**Leave out:** real login, uploads, push, payments, web.

**Done when**

- [ ] Both flows can be completed end to end on a real iPhone and a real Android phone.
- [ ] The feed scrolls smoothly on an iPhone 13 class device in a release build.
- [ ] Swipe right leads to interest, acceptance, then chat, across the demo switch.
- [ ] Swipe left starts a cooldown that appears in Matches.
- [ ] The app works with VoiceOver, and without using gestures.
- [ ] The disclaimer is on every startup profile, and no banned words appear.

**Kickoff prompt**

```
Read all of plan.md, then Phase 1 of implementation-plan.md.
Build step 1A only. Every screen must go through the api-client interface so
mocks can be replaced later. When 1A is reviewed I will ask for 1B, then 1C.
Show me your plan first.
```

### Gate A

- [ ] 5 founders and 5 investors have used the prototype. At least 4 of 5 in each group understood the streak and swipes unaided.
- [ ] The lawyer has answered the questions in plan.md section 9, and any changes are in plan.md.
- [ ] Every Proposed decision in plan.md section 14 is confirmed or changed.

Phase 2 can begin while waiting for the lawyer. **No real investors may be invited until that review is done.**

---

## Phase 2: Backend core, accounts and profiles

**Goal:** real people can sign up as a startup or investor and have a profile.

**Needed from you:** Google, LinkedIn and Apple sign-in credentials, and an email sender.

**Build**

1. Prisma schema for users, identities, startups, members, investor profiles, past investments and audit log. Later tables arrive with their phases.
2. Sign-in with Google, LinkedIn, Apple and email code. Access tokens last 15 minutes. Refresh tokens rotate, are stored hashed, and reuse signs out that session family. Mobile keeps tokens in secure storage.
3. Role choice, 18+ check, consent notice with stored version and time.
4. Startup profile create and edit, with time zone and starting cadence. Investor profile with thesis and past investments.
5. One permission layer used by all routes.
6. Rate limits, stricter on sign-in.
7. The real `api-client`, replacing mocks for accounts and profiles.

**Main endpoints**

```
POST   /auth/{google|linkedin|apple}   POST /auth/email/start   POST /auth/email/verify
POST   /auth/refresh                   POST /auth/logout
GET    /me                             PATCH /me                DELETE /me
POST   /startups                       PATCH /startups/:id      GET /startups/:slug
PUT    /investor-profile               POST /investor-profile/submit
```

**Done when**

- [ ] All four sign-in methods work on a phone.
- [ ] A reused refresh token is rejected and ends the session.
- [ ] One startup cannot edit another's profile, proven by a test.
- [ ] A guest can read a public startup profile and nothing private.
- [ ] `DELETE /me` removes personal data and works from the app.

**Kickoff prompt**

```
Read plan.md sections 3, 9 and 11, and Phase 2 of implementation-plan.md.
Build accounts and profiles. Write permission tests before the routes.
Use fake sign-in providers in tests. Tell me exactly which credentials you
need and where they go. Show me your plan first.
```

---

## Phase 3: Posts and video

**Goal:** a founder records an update on a phone and it plays smoothly for others.

**Needed from you:** AWS account in `ap-south-1` with billing alerts, S3 bucket, CloudFront and MediaConvert access.

**Build**

*3A: upload and processing*

1. Post and media tables. States: `draft`, `uploading`, `processing`, `published`, `failed`, `removed`.
2. Direct upload to private storage using signed URLs. Resumable, with size and type limits.
3. Worker checks the real duration and file type, creates thumbnails, starts transcoding to HLS, and stores frame hashes.
4. Record `published_at` from the server when the upload is complete and publish is tapped, not when processing ends.
5. Playback through CloudFront, with originals never public.

*3B: posting experience*

6. Record or pick a vertical video; pick a screen recording; write text + photo.
7. Tags, caption, preview, the secrets reminder for screen recordings, and the "will not count" notice under 30 seconds.
8. Background upload with progress, retry, and recovery after the app is closed.
9. Profile timeline, caption editing with "Edited", and delete.

**Main endpoints**

```
POST   /posts                 POST /posts/:id/upload-url    POST /posts/:id/publish
PATCH  /posts/:id             DELETE /posts/:id             GET /startups/:slug/posts
```

**Done when**

- [ ] A 90 second video from an iPhone and an Android phone uploads on 4G and plays.
- [ ] Losing the connection halfway resumes without creating a second post.
- [ ] A renamed non-video file, a 10 second video and a 2 minute video are rejected by the server.
- [ ] A duplicate clip is detected in tests, including after re-encoding.
- [ ] Failed processing shows the founder a clear message and a retry.

**Kickoff prompt**

```
Read plan.md sections 4 and 11, and Phase 3 of implementation-plan.md.
Build step 3A only, with a local stand-in for MediaConvert so it runs without
AWS. Never trust duration or file type from the client. Show me your plan first.
```

---

## Phase 4: Streak engine

**Goal:** streaks that are exactly right. This is the heart of the product, so build it test first.

**Build**

1. In `packages/core`, pure functions that take posts, cadence changes, shield uses, time zone and `now`, and return windows, current streak, longest streak, shield status and badges.
2. Tables for cadence changes, windows, shield uses and badges.
3. Delayed jobs at window close and at the end of the 24 hour shield period, plus an hourly sweep that catches anything missed.
4. A rebuild command that recalculates any startup's streak from source records.
5. Shield use, cadence change with its 30 day limit, and the real streak panel.
6. Reminder events at 24 hours and 3 hours. Delivery comes in Phase 6.

**Window states**

```
open -> kept
open -> at_risk -> shielded    (shield used within 24 hours)
open -> at_risk -> missed      (24 hours pass)
open -> missed                 (no shield available)
kept -> missed                 (moderation removes the points; reversible on appeal)
```

**Tests to write first**

| Case | Expected |
|---|---|
| One 30 second video in a daily window | Kept |
| One 29 second video | Not kept |
| One text + photo post | Not kept |
| Two text + photo posts in one window | Kept |
| Two full posts in one window | Streak rises by 1, not 2 |
| Published at 23:59:59 local time | Counts for that day |
| Published at 00:00:00 local time | Counts for the next window |
| Processing finishes after the deadline | Still counts |
| Missed, then shield used at 23 hours | Streak kept, number unchanged |
| Missed, shield attempted at 25 hours | Refused, streak is 0 |
| Late post while at risk | Counts for the new window only |
| Second miss in the same month | No shield, streak is 0 |
| Misses on 31 January and 1 February | Each month's shield can be used |
| Weekly changed to daily mid-window | Applies from the next window |
| Second cadence change within 30 days | Refused |
| Time zone with daylight saving | Windows close at local midnight |
| Founder deletes a post from a closed window | Streak unchanged |
| Moderation removes the only post in a window | Window missed, streak recalculated |
| Appeal succeeds | Original streak returns |
| Weekly streak covering 365 days, no shields | Ironclad |
| Same, with one shield | No Ironclad |
| Every 10 days for 365 days | No Ironclad |
| Close job runs twice | Same result |
| Rebuild from source records | Matches live result |

**Done when**

- [ ] Every case above passes.
- [ ] Randomised tests show that rebuild always equals the live result.
- [ ] Stopping the worker across a deadline and restarting it gives correct streaks.
- [ ] The app always shows cadence beside the number.

**Kickoff prompt**

```
Read plan.md section 5 twice, then Phase 4 of implementation-plan.md.
Write the full test table first in packages/core and show me the failing tests.
If any case is ambiguous, ask before coding. Only then implement, with no
database or system clock in the core functions.
```

---

## Phase 5: Discover, follow, pass and interest

**Goal:** a real feed, with real signals.

**Build**

1. Tables for follows, passes, interests and view events.
2. Cooldown and interest rules in `packages/core`, using the exact durations in plan.md.
3. Feed endpoint with cursor paging: filter out excluded startups, score, apply the new startup slots and the 10 reel gap. Weights live in configuration.
4. "Since you last saw them" summary for returning startups.
5. Express interest, withdraw, accept, decline and expiry. Only verified investors can express interest.
6. The 5 second Undo: the client waits before sending, and sends at once if the app goes to the background.
7. Watch events sent in batches.
8. Connect Discover, Following, and the cooldown list to real data.

**Main endpoints**

```
GET    /feed/discover        GET /feed/following        POST /events/views
PUT    /startups/:id/follow  DELETE /startups/:id/follow
POST   /startups/:id/pass    POST /startups/:id/interest
POST   /interests/:id/{accept|decline|withdraw}
GET    /interests            GET /cooldowns
```

**Done when**

- [ ] Four passes give 14, 21, 30 and 60 days, tested with a controlled clock.
- [ ] A startup with no new post stays hidden after its cooldown.
- [ ] A passed startup still appears in Following if followed.
- [ ] Two simultaneous right swipes create one interest.
- [ ] An unverified investor is refused by the server, not only by the interface.
- [ ] No startup-facing response reveals who passed.
- [ ] The feed endpoint meets the 300 ms target with 1,000 startups and 20,000 posts seeded.

**Kickoff prompt**

```
Read plan.md section 6 and Phase 5 of implementation-plan.md.
Start with cooldown and interest rules in packages/core, tests first. Then the
feed endpoint with a load test on seeded data. Then connect the screens.
Show me your plan first.
```

---

## Phase 6: Matches, chat, meetings and notifications

**Goal:** an accepted interest becomes a real conversation.

**Needed from you:** Firebase project, Apple push key.

**Build**

1. Match created in the same transaction as acceptance.
2. Chat over Socket.io with the Redis adapter. Messages are saved first, then sent live. Each has a client-made id, so retries never duplicate.
3. Read receipts, history paging, and catch-up after reconnecting.
4. Unmatch, which closes the chat for both.
5. Meetings: propose up to 3 slots, choose one, paste a link, send a calendar file to both.
6. Push and in-app notifications: interest received, accepted, new message, meeting updates, streak reminders, shield available. Preferences for each type, and quiet hours.

**Main endpoints**

```
GET    /matches              DELETE /matches/:id
GET    /matches/:id/messages POST /matches/:id/messages
POST   /matches/:id/meetings POST /meetings/:id/{choose|cancel}
GET    /notifications        PUT /notification-preferences
```

**Done when**

- [ ] Two phones can chat, including after one goes offline and returns.
- [ ] Someone outside the match cannot read or join the chat, proven by a test.
- [ ] Meeting times are correct for people in different time zones.
- [ ] Tapping a notification opens the right screen, even from a closed app.
- [ ] A reminder is not sent when the window has already been kept.

**Kickoff prompt**

```
Read plan.md section 6 (interest, chat and meetings) and Phase 6 of
implementation-plan.md. Check permissions on every socket event, not only at
connection. Show me your plan first.
```

---

## Phase 7: Trust, safety, admin and privacy

**Goal:** safe enough to invite real people. Required before the alpha.

**Build**

1. Report for posts, profiles and messages. Block, which hides both sides everywhere.
2. Automatic checks on text, plus flags for wording that solicits investment. Flagged posts go to a review queue.
3. Admin console in `apps/web`: investor verification, report queue, post removal and restore, user suspension, streak viewer with rebuild. Admins must use two-factor sign-in, and every action is logged.
4. Appeals for removed posts and duplicate flags.
5. Privacy: data export, deletion across database and storage, retention jobs, consent records.
6. Terms, privacy policy, community rules and contact page. Use the lawyer's text, or mark clearly as draft.
7. Error tracking, uptime checks, and alerts for failed streak and video jobs. No personal data in logs.
8. Staging and production environments, automated database backups, and one tested restore.

**Done when**

- [ ] A reported post can be removed in the admin console, and the streak recalculates.
- [ ] A blocked user disappears from feed, profile, matches and chat.
- [ ] Deleting an account removes its videos from storage.
- [ ] A normal user gets refused on every admin route.
- [ ] A backup has actually been restored to a separate database.

**Kickoff prompt**

```
Read plan.md sections 3 and 9, and Phase 7 of implementation-plan.md.
Then review the whole codebase for missing permission checks, exposed personal
data and banned wording. List what you find before fixing anything.
```

### Gate B: closed alpha

- [ ] Legal review complete and reflected in the product.
- [ ] App available through TestFlight and Google Play testing.
- [ ] 20 to 30 startups post for 30 days, then 15 to 20 verified angels join.
- [ ] Alpha thresholds in plan.md section 12 met. If not, stop and learn before building further.

---

## Phase 8: Metrics cards

**Goal:** real numbers, honestly labelled.

**Needed from you:** the answer to which tools the cohort really uses, and developer apps for each provider.

**Build**

1. One provider interface: connect, refresh, fetch metrics, disconnect.
2. Start with GitHub and whichever payment tool the cohort uses most. Then the other payment tool, Google Analytics, Notion and custom JSON.
3. Tokens encrypted with a managed key, read-only scopes, revoked on disconnect.
4. Card drafts the founder reviews, chooses metrics for, and publishes.
5. Server signature over source, period, values and fetch time. Public check page.
6. Trust labels exactly as in plan.md section 4.
7. Custom JSON: HTTPS only, block private and internal addresses including after redirects, strict size and time limits.

**Done when**

- [ ] A card from a sandbox account shows the correct figures, currency and period.
- [ ] Changing one stored value makes the check page report a mismatch.
- [ ] An identical second card earns no points.
- [ ] A custom endpoint pointing to an internal address is refused.
- [ ] Notion and custom cards cannot receive the Verified label.
- [ ] No token appears in logs, responses or error reports.

**Kickoff prompt**

```
Read plan.md section 4 and Phase 8 of implementation-plan.md.
Build the provider interface and GitHub first, end to end. Check each
provider's current API docs and use the narrowest read-only scope available.
Show me your plan first.
```

---

## Phase 9: Web app, public pages and startup analytics

**Goal:** profiles worth sharing, a desktop option for investors, and useful feedback for founders.

**Build**

1. Public startup and post pages, fast and indexable, with share previews and the disclaimer. Links open the app when installed.
2. Investor web app: feed with keyboard controls, following, matches and chat.
3. Startup analytics in the app: views, completion, follows, funnel from view to match, top reels. Built from daily summaries, not raw events.
4. Invite links for the referral beta.

**Done when**

- [ ] A shared profile link shows a good preview in WhatsApp and LinkedIn.
- [ ] A removed or private profile is not reachable or indexable.
- [ ] Analytics totals match a manual count on seeded data.
- [ ] Startups see pass totals only, never identities.
- [ ] Main web flows work with a keyboard alone.

**Kickoff prompt**

```
Read plan.md sections 7, 8 and 9, and Phase 9 of implementation-plan.md.
Reuse packages/core, contracts and api-client. Write web screens separately
from mobile. Build public pages first. Show me your plan first.
```

### Gate C: referral beta

- [ ] Beta thresholds in plan.md section 12 met.
- [ ] Top 10 user complaints from alpha and beta fixed or deliberately declined.

---

## Phase 10: Launch hardening

**Goal:** ready for strangers.

**Build**

1. Security review: permissions, uploads, sessions, rate limits, dependencies. Get a person outside the project to test it too.
2. Load test the feed, chat and publishing at 10 times beta traffic.
3. Measure every quality target in plan.md section 11 and fix what misses.
4. Zoom link creation, with pasted links as a fallback.
5. Accessibility pass on real devices.
6. Store listings, privacy labels, screenshots, age rating, and a demo account for reviewers.
7. Runbooks: streak incident, video backlog, data breach, abusive user.
8. Feature switches for registration, posting and interest.

**Done when**

- [ ] No open critical or high security issue.
- [ ] All quality targets measured, with results saved in `docs/`.
- [ ] Both stores have approved the release build.
- [ ] A practice streak incident has been run using the runbook.

**Kickoff prompt**

```
Read plan.md sections 9 and 11, and Phase 10 of implementation-plan.md.
Do not add features. Audit first and give me a ranked list with evidence for
each finding. We will agree what to fix before you change code.
```

### Gate D: public launch

- [ ] Phase 10 complete, support inbox staffed, moderation response time agreed.
- [ ] Founders sign off on the final store and press copy against plan.md section 9.

---

## Phase 11: Viewer tiers and billing

**Goal:** first revenue. Start only when the billing condition in plan.md section 12 is met.

**Needed from you:** payment provider account approved for international subscriptions, tax advice, and legal confirmation on the Scout Signal.

**Build**

1. Daily sector summaries, hiding any group smaller than 5 startups.
2. Observer: sector dashboard, filters, saved lists. Analyst: trends, comparisons, CSV export. Scout: Scout Signal.
3. Web checkout, plan changes, cancellation, failed payments, invoices.
4. Access decided on the server from verified payment webhooks.
5. No mention of paid tiers in the mobile app.

**Done when**

- [ ] Subscribe, upgrade, cancel, failed payment and refund all work in the provider's test mode.
- [ ] A repeated or out-of-order webhook does not give wrong access.
- [ ] Exports contain no private metrics, chats, interests or passes.
- [ ] A Scout Signal cannot open a chat.

**Kickoff prompt**

```
Read plan.md sections 3, 9 and 10, and Phase 11 of implementation-plan.md.
Start with the privacy rules for aggregated data and tests that prove small
groups stay hidden. Then billing, in test mode only. Show me your plan first.
```

---

## When something goes wrong

| Situation | Do this |
|---|---|
| Claude Code invents a rule | Add the real rule to `plan.md`, then ask it to redo the change |
| A phase grows too large | Split it into steps here before continuing |
| A bug keeps returning | Ask for a failing test first, then the fix |
| The session loses track | Commit, start a new session, give it the phase and what remains |
| A new idea appears | Put it in `docs/later.md` and review it at the next gate |
