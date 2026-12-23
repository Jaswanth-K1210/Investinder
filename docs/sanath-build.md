# What we take from Sanath's build

Source: <https://github.com/Sanath1121/Investinder>, commit `980bc6a`, read on 23 December 2026. It is a
finished v1 on Express, MongoDB, Cloudinary and Expo 51. Ours is Fastify, PostgreSQL, S3 and Expo 58, so
ideas are rebuilt here with our tests, and no file is copied. plan.md wins wherever the two disagree.

## Already in ours

| From                                  | What we built                                                                                 | Where                                               |
| ------------------------------------- | --------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| `server/src/app.ts` `/ready`          | `GET /ready`: the database decides, Redis only makes it `degraded`                            | `apps/api/src/readiness.ts`                         |
| `server/src/config/redis.ts` fallback | The API keeps serving when Redis is down. Sign-in is refused, because tries cannot be counted | `apps/api/src/redis.ts`, `app.ts`, `routes/auth.ts` |
| `server/src/server.ts` shutdown       | Closes once, in order, with a time limit, in the API, the worker and `dev:local`              | `packages/server/src/shutdown.ts`                   |
| `compression()`                       | Gzip for answers over 1 KB                                                                    | `apps/api/src/app.ts`                               |
| `logout` with `allDevices`            | "Sign out everywhere" in Settings                                                             | `routes/auth.ts`, `settings.tsx`                    |
| `ErrorBoundary.tsx`                   | A calm screen with "Start again" when a screen breaks                                         | `apps/mobile/src/app/_layout.tsx`                   |

## Use in Phase 6

| Idea                                                                                                                | Their file                                                    | What must be different here                                                                                                |
| ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Join every match room on connect, and again after reconnecting. Listeners may be added before the connection exists | `server/src/socket/index.ts`, `mobile/src/services/socket.ts` | Check membership and account status on every event. Catch up on missed messages after reconnecting: theirs does not        |
| Send over HTTP when the socket is down, through the same code                                                       | `match.controller.ts` `sendMessage`                           | One service for both paths, with the client-made id, so a retry never makes two messages                                   |
| "Typing" that stops after 1.8 seconds                                                                               | `mobile/app/matches/[id].tsx`                                 | Never stored. Limited per socket                                                                                           |
| Match list with last message and unread count, in a fixed number of queries                                         | `match.controller.ts` `enrichMatches`, `Match.ts`             | Page with a cursor, not page numbers                                                                                       |
| No push for someone who is reading the chat                                                                         | `isUserOnline`                                                | Theirs counts per server, so it is wrong with two servers. Ask through the Redis adapter                                   |
| Cut sockets on suspension                                                                                           | `disconnectUserSockets`                                       | Also on sign out everywhere, account deletion, block and unmatch, and on every server                                      |
| Meeting reminder 30 minutes before, claimed first so it is sent once                                                | `reminder.service.ts`                                         | A delayed job with a sweep, like streak reminders. Skip cancelled and moved meetings. Times in each person's own time zone |
| Unread count, mark one, mark all                                                                                    | `match.controller.ts`                                         | Preferences for each type and quiet hours come on top                                                                      |
| Android channel for each type, and one function that turns a notification into a screen                             | `mobile/src/services/notifications.ts`                        | Also when the app was closed. The server sends ids, never message text                                                     |
| Remove push tokens the service calls dead, and on sign-out                                                          | `push.service.ts` `processTickets`                            | A table with one row for each device. Theirs keeps one for each person. FCM, not Expo push                                 |

## Use in Phase 7

| Idea                                                                                                                               | Their file                                       | What must be different here                                               |
| ---------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ | ------------------------------------------------------------------------- |
| Report reasons, details up to 1,000 characters, one open report for each person and item, never your own content, 10 in 15 minutes | `report.controller.ts`, `rateLimiter.ts`         | Add posts. A unique index, not a lookup first                             |
| Review with status, action, notes, reviewer and time                                                                               | `admin.controller.ts` `reviewReport`             | Every action goes to the audit log, in the same transaction               |
| Nobody can suspend themselves or another admin. Suspension ends sessions and sockets                                               | `toggleSuspend`                                  | "Suspend" and "restore" as two actions. A toggle sent twice undoes itself |
| Overview numbers, search and filters, a person's page with reports against them                                                    | `getPlatformStats`, `listUsers`, `getUserDetail` | Two-factor sign-in, and no numbers about money                            |
| First admin made by a command, not by an open route                                                                                | `scripts/seed-admin.ts`                          | Use our email code. No password                                           |
| Error tracking that does nothing without a key                                                                                     | `config/sentry.ts`                               | Remove personal data before sending                                       |

## Use later

- **Phase 9:** 30 day trends with empty days shown as 0, change against the week before, funnel from view to
  match (`analytics.controller.ts`). The sectors of interested investors only from 5 investors up, or they
  reveal who it was.
- **Phase 10:** the list of endpoints and the mix of data in their load test (`LAST_UPDATE.md` section 3), and
  their launch checklist (`EXTERNAL_ACTIONS.md`).

## Not taken

| What                                                                                              | Why                                                                    |
| ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Funding ask, ARR, round stages, cheque size, "fundraising active", deck upload, memo export       | plan.md section 9, rules 1 and 2                                       |
| Files and images in chat                                                                          | plan.md section 6                                                      |
| Super likes, startups swiping on investors                                                        | plan.md section 6: interest goes from a verified investor to a startup |
| "An investor viewed your profile" alerts                                                          | Startups see totals only                                               |
| Unmatching that deletes the messages, and account deletion that deletes reports about that person | Safety records stay for 1 year without names                           |
| Passwords and password reset                                                                      | We sign in with Google, LinkedIn, Apple or an email code               |
| Email addresses in logs                                                                           | CLAUDE.md                                                              |
| MongoDB, Cloudinary, NativeWind, Expo 51                                                          | plan.md section 11                                                     |
