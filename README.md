# Investinder

A mobile-first platform where startup founders document their journey in short updates, and
investors discover them by watching who keeps showing up. `plan.md` is the source of truth.

## Set up

You need Node 22.13 or newer on the 22 line (or 24.3+), pnpm 10 (`npm install -g pnpm@10.32.1`),
and [FFmpeg](https://ffmpeg.org/download.html) 6 or newer on the PATH, which checks and converts uploaded videos.

```
pnpm install
pnpm dev:local
```

`dev:local` runs the API and the worker in one process, with light local replacements instead of
PostgreSQL and Redis. Open http://localhost:4000/health to check it.

In a second terminal, start one of:

```
pnpm dev:web       # http://localhost:3000
pnpm dev:mobile    # press w for the browser, or scan the code with Expo Go
```

On a real phone, `localhost` is the phone itself. Start the app with your computer's network address:

```
# PowerShell
$env:EXPO_PUBLIC_API_URL = "http://192.168.1.20:4000"; pnpm dev:mobile
# macOS or Linux
EXPO_PUBLIC_API_URL=http://192.168.1.20:4000 pnpm dev:mobile
```

Settings are listed in `.env.example`.

## Check your work

```
pnpm lint          # ESLint, and the banned wording check from plan.md section 9
pnpm typecheck
pnpm test
```

`TEST_SUITE=integration pnpm test:integration` needs real services and runs in GitHub Actions.

## Layout

| Path                  | What                                                       |
| --------------------- | ---------------------------------------------------------- |
| `apps/mobile`         | Expo app for iOS and Android                               |
| `apps/web`            | Next.js: public pages, investor app, viewer app, admin     |
| `apps/api`            | Fastify REST API and Socket.io                             |
| `apps/worker`         | Background jobs                                            |
| `packages/core`       | Pure product rules                                         |
| `packages/contracts`  | Zod schemas shared by all apps                             |
| `packages/api-client` | Typed client, real and mock                                |
| `packages/db`         | Prisma schema, migrations, seed                            |
| `packages/server`     | Server-only adapters and services shared by API and worker |
| `packages/tokens`     | Colours, type scale, spacing                               |
| `packages/config`     | Shared TypeScript, ESLint and Vitest settings              |
| `infra`               | Docker Compose, cloud definitions                          |
| `docs`                | Decisions, open items, runbooks                            |
