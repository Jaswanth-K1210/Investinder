# Progress

This file is the memory of the build. A new session should be able to continue from it alone.
Read CLAUDE.md first, then this file, then the current phase in implementation-plan.md.

## Now

- **Current phase:** none. Phases 0 to 5 are done
- **Next action:** STOPPED at the Docker question in CLAUDE.md. Wait for "OK" or "Not now", then continue with Phase 6
- **Read before Phases 6, 7, 9 and 10:** docs/sanath-build.md, the good parts of Sanath's build and how to use them
- **CI visibility:** yes, through `gh run list` and `gh run view`

## Environment

- Windows 11, 7.4 GB RAM, Node 22.24.0, pnpm 10.32.1, FFmpeg 8.0.1. No Docker until approved (CLAUDE.md, Docker rule).
- GitHub CLI is at `C:\Program Files\GitHub CLI\gh.exe` and is not on PATH in older shells.
- Remote: `origin` on GitHub, branch `main`.

## Status words

PASSED (with the command that proved it), TESTED WITH FAKE, PENDING DOCKER, NEEDS HUMAN, TODO.

## Phases

| Phase | State |
|---|---|
| Phase 0: Foundations | DONE. Real phone check is NEEDS HUMAN |
| Phase 1: Clickable prototype on mock data | DONE. Real phone checks are NEEDS HUMAN |
| Phase 2: Backend core, accounts and profiles | DONE. Real sign-in accounts are NEEDS HUMAN |
| Phase 3: Posts and video | DONE. Real phones on 4G and real AWS are NEEDS HUMAN |
| Phase 4: Streak engine | DONE |
| Phase 5: Discover, follow, pass and interest | DONE |
| Phase 6: Matches, chat, meetings and notifications | TODO |
| Phase 7: Trust, safety, admin and privacy | TODO |
| Phase 8: Metrics cards | TODO |
| Phase 9: Web app, public pages and startup analytics | TODO |
| Phase 10: Launch hardening | TODO |
| Phase 11: Viewer tiers and billing | TODO |

Gates A to D are for the founders and stay open: see implementation-plan.md.

---

## Phase 0: Foundations

**Plan:** pnpm + Turborepo monorepo. Packages export TypeScript source, so there is no build step between
them. One extra package, `packages/server`, holds server-only adapters shared by API and worker (queue,
later storage, mail, push). `pnpm dev:local` runs API and worker in one process with an in-memory queue,
so nothing needs Docker. CI runs lint, types, tests and build as parallel jobs, integration tests with
real PostgreSQL and Redis, a secret scan, and an Android release build.

**Steps**

- [x] 1. Monorepo with the layout above.
- [x] 2. Expo app on the current **stable** SDK, with Expo Router. Next.js 16 app. Fastify app with `GET /health`. Worker that runs one sample job. Check versions in the official docs, then pin them.
- [x] 3. Docker Compose for PostgreSQL, Redis and an S3-compatible store.
- [x] 4. `packages/tokens` from plan.md section 8.
- [x] 5. `CLAUDE.md` with the standing rules, `.env.example`, and a README with setup steps.
- [x] 6. GitHub Actions running lint, type checks and tests on every pull request.
- [x] 7. Secret scanning in CI.

**Done when**

| Check | Result | Proof |
|---|---|---|
| A fresh clone runs using only the README. | PASSED | CI job "fresh clone, following the README", run 51157702210 |
| The mobile app opens on a phone and shows the API health status. | NEEDS HUMAN | No phone here. Browser build showed "API is up", then "API is not reachable" with the API stopped. Release APK builds: run 51157702140 |
| CI passes, and fails when a type error is introduced. | PASSED | Green: run 51157702210. Deliberate type error failed only `typecheck`: run 51157713456 |

---

## Phase 1: Clickable prototype on mock data

**Plan:** Contracts first, then cooldown and interest rules as pure functions, because the mock needs the
real ones. One mock world is shared by two fictional people, so interest sent as an investor shows up
for the founder after the demo switch. Screens use only the `ApiClient` interface. Browser flows run
with Playwright at iPhone 13 size, and Maestro flows are written for real phones.

**Steps**

*1A: mock layer*

- [x] 1. Zod contracts for startups, posts, streaks, investors, interests, matches and messages.
- [x] 2. An `api-client` interface with a mock version. Screens call only this interface, so Phase 2 onward swaps in the real one without rewriting screens.
- [x] 3. Fictional seed data: 12 startups, 60 posts, 4 investors, with varied streaks including broken, shielded, brand new and Ironclad. Use invented names and licence-free or self-recorded clips.

*1B: investor flow*

- [x] 4. Discover: full-screen vertical feed with preloading of the next 2 reels; swipe up, right and left; buttons for each action; 5 second Undo.
- [x] 5. Following, Matches with cooldown progress bars, chat, Profile.

*1C: startup flow*

- [x] 6. Profile with streak panel: large number, cadence, heatmap, shields used, longest streak.
- [x] 7. Post sheet for all four formats. Mock publishing is enough.
- [x] 8. Matches with interest cards, accept and decline. Basic Analytics.
- [x] 9. A hidden switch between investor and startup views, for demos.

**Done when**

| Check | Result | Proof |
|---|---|---|
| Both flows can be completed end to end on a real iPhone and a real Android phone. | NEEDS HUMAN | Both flows pass in a browser at iPhone 13 size: `pnpm --filter @investinder/mobile test:e2e`, 9 of 9, CI run 51163533394 |
| The feed scrolls smoothly on an iPhone 13 class device in a release build. | NEEDS HUMAN | Needs a release build on a real iPhone 13 class device |
| Swipe right leads to interest, acceptance, then chat, across the demo switch. | PASSED | `e2e/prototype.spec.ts` "interest, acceptance and chat" and "swiping right", in a browser, CI run 51163533394 |
| Swipe left starts a cooldown that appears in Matches. | PASSED | `e2e/prototype.spec.ts` "swiping left starts a cooldown", in a browser, CI run 51163533394 |
| The app works with VoiceOver, and without using gestures. | NEEDS HUMAN | Every action has a labelled button and the flows pass without gestures in a browser. VoiceOver itself needs an iPhone |
| The disclaimer is on every startup profile, and no banned words appear. | PASSED | `e2e/prototype.spec.ts` "every startup profile has the disclaimer", and `pnpm check:copy` for banned words |

---

## Phase 2: Backend core, accounts and profiles

**Plan:** Permission tests first. Every API route must declare who may use it, or the server refuses to start.
The same API tests run on PGlite here and on real PostgreSQL in CI. Sign-in providers and email sit
behind interfaces and are tested with fakes. The app keeps the mock world for screens whose phase has
not come yet, and uses the real API when built with `EXPO_PUBLIC_DATA=live`. A browser flow signs up,
signs in again and deletes the account against the real API.

**Steps**

- [x] 1. Prisma schema for users, identities, startups, members, investor profiles, past investments and audit log. Later tables arrive with their phases.
- [x] 2. Sign-in with Google, LinkedIn, Apple and email code. Access tokens last 15 minutes. Refresh tokens rotate, are stored hashed, and reuse signs out that session family. Mobile keeps tokens in secure storage.
- [x] 3. Role choice, 18+ check, consent notice with stored version and time.
- [x] 4. Startup profile create and edit, with time zone and starting cadence. Investor profile with thesis and past investments.
- [x] 5. One permission layer used by all routes.
- [x] 6. Rate limits, stricter on sign-in.
- [x] 7. The real `api-client`, replacing mocks for accounts and profiles.

**Done when**

| Check | Result | Proof |
|---|---|---|
| All four sign-in methods work on a phone. | NEEDS HUMAN | TESTED WITH FAKE: `apps/api/src/auth/auth.test.ts` "works with all four methods". Real accounts: docs/needs-human.md items 3 to 7 |
| A reused refresh token is rejected and ends the session. | PASSED | `auth.test.ts` "rotates refresh tokens, and ends the session when an old one is used again", PGlite and real PostgreSQL, CI run 51167442883 |
| One startup cannot edit another's profile, proven by a test. | PASSED | `permissions.test.ts` "does not let one startup edit another", PGlite and real PostgreSQL, CI run 51167442883 |
| A guest can read a public startup profile and nothing private. | PASSED | `profiles.test.ts` "shows a guest the public profile and nothing private", and `e2e/live.spec.ts`, CI run 51167442883 |
| `DELETE /me` removes personal data and works from the app. | PASSED | `profiles.test.ts` "deletes an owner with the startup, and leaves no personal data", and from the app in a browser: `pnpm --filter @investinder/mobile test:e2e:live`, CI run 51167442883 |

---

## Phase 3: Posts and video

**Plan:** Rules first: points, length limits and copy detection are pure functions in `packages/core`. Files go
straight from the phone to storage in 8 MB parts with signed addresses, so a lost connection resumes at
the next part. A key made by the app stops a second post. The worker never trusts the app: it checks the
first bytes, measures the length by decoding, hashes one frame a second, then transcodes. Storage and
transcoding sit behind interfaces, with a local folder and FFmpeg here, and S3 and MediaConvert ready
but tested with fakes only. The app keeps an upload queue on disk that survives being closed.

**Steps**

*3A: upload and processing*

- [x] 1. Post and media tables. States: `draft`, `uploading`, `processing`, `published`, `failed`, `removed`.
- [x] 2. Direct upload to private storage using signed URLs. Resumable, with size and type limits.
- [x] 3. Worker checks the real duration and file type, creates thumbnails, starts transcoding to HLS, and stores frame hashes.
- [x] 4. Record `published_at` from the server when the upload is complete and publish is tapped, not when processing ends.
- [x] 5. Playback through CloudFront, with originals never public.

*3B: posting experience*

- [x] 6. Record or pick a vertical video; pick a screen recording; write text + photo.
- [x] 7. Tags, caption, preview, the secrets reminder for screen recordings, and the "will not count" notice under 30 seconds.
- [x] 8. Background upload with progress, retry, and recovery after the app is closed.
- [x] 9. Profile timeline, caption editing with "Edited", and delete.

**Done when**

| Check | Result | Proof |
|---|---|---|
| A 90 second video from an iPhone and an Android phone uploads on 4G and plays. | NEEDS HUMAN | A phone, 4G and real AWS are needed: docs/needs-human.md items 9 and 10. TESTED WITH FAKE: `packages/server/src/media/aws.test.ts`. In a browser with real FFmpeg a clip uploads and its stream loads: `e2e/live-posts.spec.ts`, CI run 51174305170 |
| Losing the connection halfway resumes without creating a second post. | PASSED | `posts.test.ts` "continues an interrupted upload where it stopped, as one post" on PGlite and real PostgreSQL, `outbox.test.ts` "continues after the app was closed halfway, as the same post", and `e2e/live-posts.spec.ts`, CI run 51174305170 |
| A renamed non-video file, a 10 second video and a 2 minute video are rejected by the server. | PASSED | `posts.test.ts` "refuses a renamed file, a 10 second clip and a 2 minute clip" with real FFmpeg, CI run 51174305170 |
| A duplicate clip is detected in tests, including after re-encoding. | PASSED | `posts.test.ts` "finds a copy, also after it was saved again, and after the first was deleted", `duplicate.test.ts`, CI run 51174305170 |
| Failed processing shows the founder a clear message and a retry. | PASSED | `posts.test.ts` "tells the founder when processing fails, and trying again keeps the first time", and the message and the button on the screen in `e2e/live-posts.spec.ts`, CI run 51174305170 |

---

## Phase 4: Streak engine

**Plan:** Tests first. One pure function in `packages/core/src/streak` works out the whole streak from source
records and `now`, and says when its answer can next change. A second counter in the tests, written the
other way round, checks it on random histories. Tables for windows, totals and badges only store its
result. Jobs run at the next moment of change, and a sweep every 5 minutes repairs whatever was missed.
Profiles always use the function directly, so a late worker can never show a wrong streak.

**Steps**

- [x] 1. In `packages/core`, pure functions that take posts, cadence changes, shield uses, time zone and `now`, and return windows, current streak, longest streak, shield status and badges.
- [x] 2. Tables for cadence changes, windows, shield uses and badges.
- [x] 3. Delayed jobs at window close and at the end of the 24 hour shield period, plus an hourly sweep that catches anything missed.
- [x] 4. A rebuild command that recalculates any startup's streak from source records.
- [x] 5. Shield use, cadence change with its 30 day limit, and the real streak panel.
- [x] 6. Reminder events at 24 hours and 3 hours. Delivery comes in Phase 6.

**Done when**

| Check | Result | Proof |
|---|---|---|
| Every case above passes. | PASSED | `packages/core/src/streak/engine.test.ts`, one test for each case, and through the API in `apps/api/src/routes/streak.test.ts`, PGlite and real PostgreSQL, CI run 51180814049 |
| Randomised tests show that rebuild always equals the live result. | PASSED | `packages/core/src/streak/random.test.ts` (300 histories against a second counter), and `streak.test.ts` "a rebuild from nothing always equals what was kept up to date live", CI run 51180814049 |
| Stopping the worker across a deadline and restarting it gives correct streaks. | PASSED | Real Redis and PostgreSQL: `apps/worker/src/streaks.integration.test.ts`. Lost jobs: `streak.test.ts` "is right after the worker was stopped across a deadline and its jobs were lost". CI run 51180814049 |
| The app always shows cadence beside the number. | PASSED | The number cannot be sent without its cadence (`streakSummarySchema`). On screen: `e2e/prototype.spec.ts` "every startup profile has the disclaimer and a cadence beside the streak" and `e2e/live-posts.spec.ts`, CI run 51180814049 |

---

## Phase 5: Discover, follow, pass and interest

**Plan:** Rules first: scoring, new startup slots, the 10 reel gap and paging are pure functions in
`packages/core/src/ranking.ts`. The server picks candidates with one query, ranks them, and keeps the list
for that session, so pages never repeat or skip. Swipes are checked again on every page. One lock for each
investor and startup, and a unique index, make double swipes harmless. The app collects watch events and
sends them in batches. Then the screens move from the mock to the real API.

**Steps**

- [x] 1. Tables for follows, passes, interests and view events.
- [x] 2. Cooldown and interest rules in `packages/core`, using the exact durations in plan.md.
- [x] 3. Feed endpoint with cursor paging: filter out excluded startups, score, apply the new startup slots and the 10 reel gap. Weights live in configuration.
- [x] 4. "Since you last saw them" summary for returning startups.
- [x] 5. Express interest, withdraw, accept, decline and expiry. Only verified investors can express interest.
- [x] 6. The 5 second Undo: the client waits before sending, and sends at once if the app goes to the background.
- [x] 7. Watch events sent in batches.
- [x] 8. Connect Discover, Following, and the cooldown list to real data.

**Done when**

| Check | Result | Proof |
|---|---|---|
| Four passes give 14, 21, 30 and 60 days, tested with a controlled clock. | PASSED | `apps/api/src/routes/feed.test.ts` "hides a startup for 14, 21, 30 and 60 days, and brings it back with what changed", PGlite and real PostgreSQL, CI run 51186240931 |
| A startup with no new post stays hidden after its cooldown. | PASSED | `feed.test.ts` "keeps a startup hidden after its cooldown until it posts something new", CI run 51186240931 |
| A passed startup still appears in Following if followed. | PASSED | `feed.test.ts` "still shows a passed startup in Following, newest first", and on screen in `e2e/live-discover.spec.ts`, CI run 51186240931 |
| Two simultaneous right swipes create one interest. | PASSED | `feed.test.ts` "makes one interest from two swipes at the same moment", on real PostgreSQL with parallel connections, CI run 51186240931 |
| An unverified investor is refused by the server, not only by the interface. | PASSED | `feed.test.ts` "refuses an investor who is not verified, on the server", and on screen in `e2e/live-discover.spec.ts`, CI run 51186240931 |
| No startup-facing response reveals who passed. | PASSED | `feed.test.ts` "never tells a startup who passed, or that anyone did", CI run 51186240931 |
| The feed endpoint meets the 300 ms target with 1,000 startups and 20,000 posts seeded. | PASSED | Real PostgreSQL in CI run 51186240931, `feed-load.integration.test.ts`: 95% in 183 ms for a new list, 43 ms for later pages, 44 ms for Following, one request at a time. Many at once is in docs/docker-pending.md |

---

## Between Phases 5 and 6: the best of Sanath's build

The founder asked on 23 December 2026 to use the good parts of <https://github.com/Sanath1121/Investinder>. What
fits finished phases is built. The rest waits for its phase in docs/sanath-build.md.

| Check | Result | Proof |
|---|---|---|
| The API keeps serving without Redis, and refuses sign-in tries it cannot count. | PASSED | `apps/api/src/app.test.ts` "when something it depends on is down", CI run 51271965569 |
| `/ready` says no when the database fails or hangs, while `/health` stays up. | PASSED | `app.test.ts` "is not ready without the database, whether it fails or hangs", CI run 51271965569 |
| Closing runs once, in order, and never hangs. | PASSED | `packages/server/src/shutdown.test.ts`. Stopping the real servers with a signal is in docs/docker-pending.md, CI run 51271965569 |
| Long answers are compressed. | PASSED | `app.test.ts` "compresses long answers for apps that ask for it", CI run 51271965569 |
| Signing out everywhere ends every session of that person only. | PASSED | `auth.test.ts` "signs one person out everywhere, and nobody else", and on screen in `e2e/live.spec.ts`, CI run 51271965569 |
| A broken screen offers a way back. | PASSED | `e2e/prototype.spec.ts` "a broken screen offers a way back", in a browser, CI run 51271965569 |

---

## Phase 6: Matches, chat, meetings and notifications

**Plan:** not written yet. Start from docs/sanath-build.md, "Use in Phase 6"

**Steps**

- [ ] 1. Match created in the same transaction as acceptance.
- [ ] 2. Chat over Socket.io with the Redis adapter. Messages are saved first, then sent live. Each has a client-made id, so retries never duplicate.
- [ ] 3. Read receipts, history paging, and catch-up after reconnecting.
- [ ] 4. Unmatch, which closes the chat for both.
- [ ] 5. Meetings: propose up to 3 slots, choose one, paste a link, send a calendar file to both.
- [ ] 6. Push and in-app notifications: interest received, accepted, new message, meeting updates, streak reminders, shield available. Preferences for each type, and quiet hours.

**Done when**

| Check | Result | Proof |
|---|---|---|
| Two phones can chat, including after one goes offline and returns. | TODO | |
| Someone outside the match cannot read or join the chat, proven by a test. | TODO | |
| Meeting times are correct for people in different time zones. | TODO | |
| Tapping a notification opens the right screen, even from a closed app. | TODO | |
| A reminder is not sent when the window has already been kept. | TODO | |

---

## Phase 7: Trust, safety, admin and privacy

**Plan:** not written yet. Start from docs/sanath-build.md, "Use in Phase 7"

**Steps**

- [ ] 1. Report for posts, profiles and messages. Block, which hides both sides everywhere.
- [ ] 2. Automatic checks on text, plus flags for wording that solicits investment. Flagged posts go to a review queue.
- [ ] 3. Admin console in `apps/web`: investor verification, report queue, post removal and restore, user suspension, streak viewer with rebuild. Admins must use two-factor sign-in, and every action is logged.
- [ ] 4. Appeals for removed posts and duplicate flags.
- [ ] 5. Privacy: data export, deletion across database and storage, retention jobs, consent records.
- [ ] 6. Terms, privacy policy, community rules and contact page. Use the lawyer's text, or mark clearly as draft.
- [ ] 7. Error tracking, uptime checks, and alerts for failed streak and video jobs. No personal data in logs.
- [ ] 8. Staging and production environments, automated database backups, and one tested restore.

**Done when**

| Check | Result | Proof |
|---|---|---|
| A reported post can be removed in the admin console, and the streak recalculates. | TODO | |
| A blocked user disappears from feed, profile, matches and chat. | TODO | |
| Deleting an account removes its videos from storage. | TODO | |
| A normal user gets refused on every admin route. | TODO | |
| A backup has actually been restored to a separate database. | TODO | |

---

## Phase 8: Metrics cards

**Plan:** not written yet

**Steps**

- [ ] 1. One provider interface: connect, refresh, fetch metrics, disconnect.
- [ ] 2. Start with GitHub and whichever payment tool the cohort uses most. Then the other payment tool, Google Analytics, Notion and custom JSON.
- [ ] 3. Tokens encrypted with a managed key, read-only scopes, revoked on disconnect.
- [ ] 4. Card drafts the founder reviews, chooses metrics for, and publishes.
- [ ] 5. Server signature over source, period, values and fetch time. Public check page.
- [ ] 6. Trust labels exactly as in plan.md section 4.
- [ ] 7. Custom JSON: HTTPS only, block private and internal addresses including after redirects, strict size and time limits.

**Done when**

| Check | Result | Proof |
|---|---|---|
| A card from a sandbox account shows the correct figures, currency and period. | TODO | |
| Changing one stored value makes the check page report a mismatch. | TODO | |
| An identical second card earns no points. | TODO | |
| A custom endpoint pointing to an internal address is refused. | TODO | |
| Notion and custom cards cannot receive the Verified label. | TODO | |
| No token appears in logs, responses or error reports. | TODO | |

---

## Phase 9: Web app, public pages and startup analytics

**Plan:** not written yet

**Steps**

- [ ] 1. Public startup and post pages, fast and indexable, with share previews and the disclaimer. Links open the app when installed.
- [ ] 2. Investor web app: feed with keyboard controls, following, matches and chat.
- [ ] 3. Startup analytics in the app: views, completion, follows, funnel from view to match, top reels. Built from daily summaries, not raw events.
- [ ] 4. Invite links for the referral beta.

**Done when**

| Check | Result | Proof |
|---|---|---|
| A shared profile link shows a good preview in WhatsApp and LinkedIn. | TODO | |
| A removed or private profile is not reachable or indexable. | TODO | |
| Analytics totals match a manual count on seeded data. | TODO | |
| Startups see pass totals only, never identities. | TODO | |
| Main web flows work with a keyboard alone. | TODO | |

---

## Phase 10: Launch hardening

**Plan:** not written yet

**Steps**

- [ ] 1. Security review: permissions, uploads, sessions, rate limits, dependencies. Get a person outside the project to test it too.
- [ ] 2. Load test the feed, chat and publishing at 10 times beta traffic.
- [ ] 3. Measure every quality target in plan.md section 11 and fix what misses.
- [ ] 4. Zoom link creation, with pasted links as a fallback.
- [ ] 5. Accessibility pass on real devices.
- [ ] 6. Store listings, privacy labels, screenshots, age rating, and a demo account for reviewers.
- [ ] 7. Runbooks: streak incident, video backlog, data breach, abusive user.
- [ ] 8. Feature switches for registration, posting and interest.

**Done when**

| Check | Result | Proof |
|---|---|---|
| No open critical or high security issue. | TODO | |
| All quality targets measured, with results saved in `docs/`. | TODO | |
| Both stores have approved the release build. | TODO | |
| A practice streak incident has been run using the runbook. | TODO | |

---

## Phase 11: Viewer tiers and billing

**Plan:** not written yet

**Steps**

- [ ] 1. Daily sector summaries, hiding any group smaller than 5 startups.
- [ ] 2. Observer: sector dashboard, filters, saved lists. Analyst: trends, comparisons, CSV export. Scout: Scout Signal.
- [ ] 3. Web checkout, plan changes, cancellation, failed payments, invoices.
- [ ] 4. Access decided on the server from verified payment webhooks.
- [ ] 5. No mention of paid tiers in the mobile app.

**Done when**

| Check | Result | Proof |
|---|---|---|
| Subscribe, upgrade, cancel, failed payment and refund all work in the provider's test mode. | TODO | |
| A repeated or out-of-order webhook does not give wrong access. | TODO | |
| Exports contain no private metrics, chats, interests or passes. | TODO | |
| A Scout Signal cannot open a chat. | TODO | |
