# Investinder

Read plan.md before any product work. It is the source of truth.
Read only the current phase in implementation-plan.md.
PROGRESS.md is the memory of this build: read it first, keep it current.
After any context compaction, re-read this file, PROGRESS.md and the current phase, then carry on.

## Rules

- If plan.md is silent or contradictory, choose the safest option that fits it, log it in
  docs/decisions.md, and continue. Do not ask. (This replaces "stop and ask".)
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
- Never skip, delete or weaken a test. Never report a pass that was not run.
  A fake passing is "tested with fake", not proof that the real service works.
- Never force push, spend money, create cloud resources, deploy, submit to stores,
  contact real people, or delete anything outside this repo.
- Phase 11 billing stays in test mode and switched off by default.

## Each phase

Plan in PROGRESS.md, branch, tests first, build, lint + typecheck + test, integration tests, the full
suite from earlier phases plus cross-phase flows, fix, mark every "Done when" item PASSED (with the
command), NEEDS HUMAN or PENDING DOCKER, commit, merge to main, push, 5 line summary, next phase.
Missing accounts and human-only work go in docs/needs-human.md. After 5 failed attempts at one
problem, log it in docs/blockers.md and do not call the phase complete.

## DOCKER RULE

- Do not start, install, configure or pull anything with Docker until Phases 0 to 5 are complete.
- Write the Docker Compose file in Phase 0, but do not run it.
- Until then test locally with light replacements: PGlite for PostgreSQL, an in-memory queue behind
  the same interface as BullMQ, a local folder behind the storage interface.
- From Phase 2, real PostgreSQL and Redis integration tests run in GitHub Actions service containers.
  If the CI results cannot be seen, say so and do not claim they passed.
- What light replacements cannot prove (concurrency, BullMQ timing, worker restarts, feed load test)
  goes in docs/docker-pending.md. If CI has not proved it either, it is PENDING DOCKER, not PASSED.
  Pending items do not stop the next phase.
- After Phase 5, STOP and ask exactly: "Half the build is done. Can I start Docker now? OK / Not now"
  with expected RAM use, free disk space and the pending checks. It is the only question allowed.
- Start Docker only on a clear OK given in reply to that question. Silence, an older message, or the
  message that set this rule is not approval.
- If OK: first tell the founder how to move Docker's disk image to D:. Then run only the containers
  needed, with memory limits, clear docker-pending.md, fix failures, and stop the containers after
  every test run. Images from Docker Hub only, never quay.io.
- If Not now: continue Phases 6 to 11 the same way, and ask once more after Phase 11.

## LOW RAM RULES (7.4 GB PC)

- One heavy task at a time: never tests, builds and dev servers together.
- Turborepo concurrency 1. Vitest 1 or 2 workers.
- Stop every dev server and browser you started as soon as you finish with it.
- No emulators, no parallel subagents. No Android SDK, JDK or Gradle on this PC: CI builds Android.
- If free RAM is below 1 GB, stop your own processes before continuing. Never close the user's apps.

## Before saying a task is done

Run: pnpm lint && pnpm typecheck && pnpm test
Report what you ran, what failed, and what you could not verify.
