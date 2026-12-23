# Decisions

What the founders decided, and what was chosen during the build where plan.md was silent.
plan.md stays the source of truth: any decision here that changes a rule is also in plan.md.

- **Founder**: answered on 23 December 2026 before the build started.
- **Build**: chosen during the build as the safest option that fits plan.md. Review these.

## 1. Founder answers, 23 December 2026

### Proposed decisions (plan.md section 14)

D5 to D21 are all confirmed. Clarifications:

| Q   | Decision                                                                                                                                      |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| 4   | Ironclad survives later streak breaks. It is withdrawn if moderation invalidates the streak that earned it, and returns if an appeal succeeds |
| 8   | Razorpay confirmed. Build both Stripe and Razorpay as metrics sources                                                                         |
| 14  | The Founding Startup badge is granted by an admin                                                                                             |
| 15  | "Less than 30 days old" counts from the first published post                                                                                  |
| 17  | Billing is built in test mode and switched off by default                                                                                     |
| 18  | Section 12 thresholds confirmed. Gates A to D stay unticked: only real people can pass them                                                   |

### Rules that were unclear

| Q   | Decision                                                                                                                                                                                                                                              |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 19  | A shield belongs to the month of the window's last local day. A window for 31 January uses January's shield although it closes at 00:00 on 1 February                                                                                                 |
| 20  | After a miss, windows continue on the same schedule. At risk applies only when there is a streak of 1 or more to save. While at risk the old number stays visible. If the shield is not used but the new window is already kept, the streak becomes 1 |
| 21  | If a duplicate is flagged after its window closed, points are removed and the founder has 24 hours from the flag to use an available shield. Moderation removals go straight to missed                                                                |
| 22  | Cadence and time zone changes share one 30 day limit, counted from the request. The first window after a time zone change may run up to 24 hours longer, never shorter                                                                                |
| 23  | Daily cadence gets only the 3 hour reminder. Quiet hours default to 22:00 to 08:00 local                                                                                                                                                              |
| 24  | The server measures duration, with 0.25 seconds of tolerance at each limit                                                                                                                                                                            |
| 25  | Startup stages: Idea, Prototype, Launched, Growing. No funding rounds                                                                                                                                                                                 |
| 26  | The exact disclaimer and the legal pages are exempt from the banned word check. All other copy is checked automatically                                                                                                                               |
| 27  | A post flagged for soliciting investment is hidden from Discover until reviewed, stays on the profile, and keeps its points unless removed                                                                                                            |
| 28  | "Card" is only a name. Metrics and interest cards use hairlines and whitespace, or fill the screen in the feed                                                                                                                                        |
| 29  | All four formats appear in Discover, full screen. For photos and metrics cards, 3 seconds on screen counts as completed                                                                                                                               |
| 30  | Unverified investors can use Discover, follow and pass, but not express interest                                                                                                                                                                      |
| 31  | After a decline or unmatch, the startup is hidden from Discover and interest is blocked for 60 days. After withdrawal or expiry the investor can try again at once                                                                                    |
| 32  | Startups see "fewer than 5" passes until the total reaches 5                                                                                                                                                                                          |
| 33  | Members can post, use a shield, answer interest and chat. Only the owner changes cadence, time zone, team and integrations, or deletes the startup                                                                                                    |
| 34  | Guests can open public profiles and posts on mobile and web. Viewer accounts are web only, with a waitlist until billing is on                                                                                                                        |
| 35  | An owner can hide the startup. It leaves public pages and the feed, existing matches continue, and the streak keeps running                                                                                                                           |
| 36  | Ask for the birth date, store only the result and the time of the check                                                                                                                                                                               |
| 37  | Account deletion removes personal data, media and the user's messages at once. Backups expire in 30 days. If the owner leaves, the startup is deleted unless ownership was transferred first. Safety and audit records stay 1 year without names      |
| 38  | Raw view events are kept 90 days, then daily totals only                                                                                                                                                                                              |
| 39  | CLAUDE.md says: choose the safest option and log it here, instead of stop and ask                                                                                                                                                                     |
| 40  | Staging and production infrastructure code is written and validated but never applied. Backup and restore are tested locally                                                                                                                          |
| 41  | Scout Signals: 10 a month per Scout, and one per startup every 30 days                                                                                                                                                                                |
| 42  | Sign-up is India only, set in configuration. In production, registration and the investor feed start switched off                                                                                                                                     |

### Accounts

None are ready (43 to 51). Real integrations are built behind interfaces and tested with fakes.
See needs-human.md. App ID `com.kriaa.investinder`, operator Kriaa Systems, placeholder domain
and support email. No lawyer has reviewed plan.md section 9, so legal pages are marked DRAFT.

### Machine and process

| Q   | Decision                                                                                                                                                                      |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 53  | Push to main after each phase. Never force push. A short-lived CI test branch with a deliberate type error is allowed; delete it afterwards. The founder runs `gh auth login` |
| 54  | No Docker for now. See the Docker rule                                                                                                                                        |
| 55  | The founder closes apps and turns off sleep. See the low RAM rules                                                                                                            |
| 56  | No Android phone connected. App flows run in a browser build, Maestro flows are written, real phone checks are NEEDS HUMAN                                                    |
| 57  | Do not install the Android SDK or JDK or run Gradle on this PC. The Android build is proved in GitHub Actions                                                                 |
| 58  | No iPhone or Mac. No uploads to Expo's cloud builder. iOS checks are NEEDS HUMAN                                                                                              |
| 59  | npm packages and the Playwright browser are allowed. No Docker images until Docker is approved. Later images come from Docker Hub, never quay.io                              |
| 60  | Demo videos are generated with the installed FFmpeg                                                                                                                           |

### Docker rule (overrides Step 3 of the brief and implementation-plan.md)

- Do not start, install, configure or pull anything with Docker until Phases 0 to 5 are complete.
- Write the Docker Compose file in Phase 0, but do not run it.
- Until then, test locally with light replacements: PGlite or similar for PostgreSQL, an in-memory
  queue behind the same interface as BullMQ, and a local folder behind the storage interface.
- From Phase 2, run the real PostgreSQL and Redis integration tests in GitHub Actions service
  containers. If the CI results cannot be seen, say so and do not claim they passed.
- Anything light replacements cannot prove (concurrency, BullMQ timing, worker restarts, feed load
  test) goes in docker-pending.md. If CI has not proved it either, mark it PENDING DOCKER, not
  PASSED. Pending items do not stop the next phase.
- After Phase 5, STOP and ask exactly: "Half the build is done. Can I start Docker now? OK / Not now".
  Include expected RAM use, free disk space and the pending checks. This is the only question
  allowed during the build.
- Start Docker only if the founder clearly says OK. Silence, an older message, or the message that
  set this rule is not approval.
- If OK: first tell the founder how to move Docker's disk image to D:. Then run only the containers
  needed, with memory limits, clear docker-pending.md, fix failures, and stop the containers after
  every test run.
- If Not now: continue Phases 6 to 11 the same way, and ask once more after Phase 11.

### Low RAM rules

- One heavy task at a time: never tests, builds and dev servers together.
- Limit Turborepo to 1 task and Vitest to 1 or 2 workers.
- Stop every dev server and browser started here as soon as it is finished with.
- No emulators and no parallel subagents.
- If free RAM is below 1 GB, stop our own processes before continuing. Never close the founder's apps.

### Overrides of implementation-plan.md

"Show me your plan first", "stop and ask" and the wait at Gates A to D do not apply to this build.
All phases run in order in one go, except for the Docker question after Phase 5.

## 2. Build decisions

| ID  | Phase | Decision                                                                                                                       | Why                                                                                                                                                         |
| --- | ----- | ------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B1  | 0     | Added `packages/server` for server-only adapters and services shared by API and worker                                         | The layout has no home for them, and `core` must stay pure                                                                                                  |
| B2  | 0     | TypeScript 6.0.3, not 7.1                                                                                                      | Expo SDK 58 pins 6.0, and typescript-eslint supports up to 6.0                                                                                              |
| B3  | 0     | Prisma 7.10.1, not 8                                                                                                           | npm's "latest" is an 8.0 release candidate                                                                                                                  |
| B4  | 0     | BullMQ 5.81.6, not 6                                                                                                           | Maintained line with the API this code was written against                                                                                                  |
| B5  | 0     | SeaweedFS from Docker Hub as local S3                                                                                          | S3 compatible, light, and not on quay.io                                                                                                                    |
| B6  | 0     | Mobile end-to-end tests run on the browser build of the Expo app                                                               | No phone or emulator here. It proves flows, not native behaviour                                                                                            |
| B7  | 1     | Dependencies for Phases 1 to 6 were installed in one batch                                                                     | The development disk is slow, and each install costs minutes                                                                                                |
| B8  | 1     | The mock already uses the real cooldown and interest rules from `packages/core`                                                | One set of rules, so the prototype cannot teach testers something the product does not do                                                                   |
| B9  | 1     | The demo switch is a long press on the Profile title                                                                           | Hidden from testers, easy for whoever guides the session                                                                                                    |
| B10 | 1     | After publishing, the app goes to the profile at once instead of waiting for a refresh                                         | A slow network could pull a founder out of their next update                                                                                                |
| B11 | 2     | Birth dates are checked once and not stored. Only the time of the check is kept                                                | plan.md asks for an 18+ check, not for birth dates. Less personal data to protect                                                                           |
| B12 | 2     | Someone who signs in with a new provider joins an existing account only if the provider says the email is verified             | Otherwise anyone could take over an account by typing its address elsewhere                                                                                 |
| B13 | 2     | The role cannot be changed after it is chosen                                                                                  | Startups and investors see different private data                                                                                                           |
| B14 | 2     | Registration starts closed in production, and India is the only country                                                        | plan.md section 9, until the lawyer has answered                                                                                                            |
| B15 | 2     | Production refuses to start without a secret and an email sender                                                               | The fallback prints sign-in codes, which must never reach real logs                                                                                         |
| B16 | 2     | The app runs on fictional data unless it is built with `EXPO_PUBLIC_DATA=live`                                                 | Later screens still need the mock until their phase is built                                                                                                |
| B17 | 2     | Tests load a saved copy of the migrated database, named after a hash of the migrations                                         | Creating a database for each test file took over 10 seconds on this disk                                                                                    |
| B18 | 3     | Files go to storage in 8 MB parts with signed addresses. A key made by the app identifies the post                             | A lost connection resumes at the next part, and sending again can never make a second post                                                                  |
| B19 | 3     | The server measures length by decoding the video, with no extra tolerance beyond the one in `packages/core`                    | Containers can lie about length, and plan.md says never to trust the client                                                                                 |
| B20 | 3     | The original file is deleted as soon as the post is live                                                                       | It can show more than the founder meant to publish, and it is no longer needed                                                                              |
| B21 | 3     | Finished video is served from public addresses that cannot be guessed, and is deleted when the post is                         | Posts are public anyway. Signed playback would add cost and break sharing                                                                                   |
| B22 | 3     | A deleted post keeps its row, points and frame hashes, but not its words or files                                              | plan.md section 5 says deleting never changes a closed window, and copies of deleted posts must not count                                                   |
| B23 | 3     | A failed video keeps the time it was first published                                                                           | plan.md section 5: slow or broken processing never costs a founder their streak                                                                             |
| B24 | 3     | MediaConvert is asked for its progress by a delayed job, not by a webhook                                                      | One path for the local and the real transcoder, and nothing more to secure                                                                                  |
| B25 | 3     | Signed-in people are rate limited per account, others per network address                                                      | Many people share one address on Indian mobile networks                                                                                                     |
| B26 | 3     | Metrics cards are hidden in the live app until Phase 8                                                                         | The server refuses them until a real source is connected                                                                                                    |
| B27 | 4     | One function works the whole streak out from posts, changes and shields. Profiles always use it directly                       | Nothing can drift. Stored windows and totals are for the feed and the jobs, and can be rebuilt at any time                                                  |
| B28 | 4     | A shield is tied to the closing moment of the window it saved                                                                  | Window numbers move if a slow first video finishes late, and one day can fall in two windows after a time zone change                                       |
| B29 | 4     | The sweep runs every 5 minutes, not every hour                                                                                 | It only looks at streaks whose moment has passed, so it costs little, and a lost job is repaired sooner                                                     |
| B30 | 4     | A window that loses its points to moderation is missed at once, with no shield                                                 | plan.md gives shields for days without a post, not for removed posts. An appeal restores everything                                                         |
| B31 | 4     | A copy that is flagged after its window closed gives 24 hours from the flag to use a shield                                    | The founder could not know earlier that the window was not kept                                                                                             |
| B32 | 4     | A cadence change before the first post applies at once and is not shown                                                        | There was no streak yet that could be made easier                                                                                                           |
| B33 | 4     | A request made at the exact moment a window opens waits for the next window, like a post at that moment counts for the new one | One rule for both                                                                                                                                           |
| B34 | 4     | A worker that was away sends only the most urgent reminder, and each reminder is recorded once                                 | Two reminders at once would nag                                                                                                                             |
| B35 | 5     | A ranked list of up to 200 reels is stored for each feed session, and pages walk through it                                    | Pages never repeat or skip while posts and scores change. Swipes, blocks and the 10 reel gap are checked again on every page. Lists are deleted after a day |
| B36 | 5     | Reels someone has already watched come after all new ones                                                                      | plan.md is silent. Otherwise the best startups would open the feed every time                                                                               |
| B37 | 5     | Each startup offers its 3 newest posts to Discover, and only the newest after a cooldown                                       | The gap rule rarely lets more through, and plan.md asks for the newest reel on return                                                                       |
| B38 | 5     | A video counts as completed at 90% of its length, a photo or card after 3 seconds. The server decides                          | plan.md gives no number. Few people stay for the last frame                                                                                                 |
| B39 | 5     | Views count each person once for each post. Raw events have ids made by the app                                                | A batch can be sent again after a lost connection, and nobody can inflate a number by looping                                                               |
| B40 | 5     | Interest resets the pass count, but passes stay stored for the totals in Phase 9                                               | plan.md section 6 resets the count. Startups only ever see totals                                                                                           |
| B41 | 5     | A swipe that is sent twice returns the first interest instead of an error                                                      | The investor sees the same result either way                                                                                                                |
| B42 | 5     | `matches` is created with the acceptance now, and `GET /matches` works, although chat comes in Phase 6                         | The Matches screen shows matches, interest and cooldowns together, and excluded startups depend on matches                                                  |
| B43 | 5     | The investor feed has its own switch, `INVESTOR_FEED_OPEN`, off in production                                                  | plan.md section 9 and D30                                                                                                                                   |
| B44 | 5     | Investors who chose "Save for now" can finish verification from their profile                                                  | Without it they could never express interest                                                                                                                |
| B45 | 5     | Good parts of Sanath's separate build are rebuilt here, never copied. docs/sanath-build.md says what, where and when           | The founder asked for the best of all builds. The stacks differ, and plan.md stays the source of truth                                                      |
| B46 | 5     | When Redis is down the API keeps serving without rate limits, but every sign-in route refuses                                  | Before, every request failed. Sign-in stays closed because tries could not be counted                                                                       |
| B47 | 5     | `/ready` depends on the database only. Redis down is `degraded` and still gets traffic                                         | Otherwise one Redis problem would take every server away at once                                                                                            |
| B48 | 5     | "Sign out everywhere" ends all sessions at once, but access tokens already given out work for up to 15 minutes                 | The token itself carries its end time. The app says so                                                                                                      |
