# Later

Ideas that are not in the current phase. Review at the next gate.

- Sign-in limits still count per network address. People behind one mobile carrier address share them. Watch
  this after launch, and consider a limit per email address as well. (Phase 3)
- Android stops a running transfer when the system closes the app. The queue carries on at the next start. A
  native background worker would finish it sooner. (Phase 3)
- Startups that stopped posting still get a new window, and so a reminder, every cadence. Phase 6 should stop
  reminding after a few missed windows. (Phase 4)
- Raw view events must go after 90 days, with daily totals kept (plan.md section 9). The daily totals are part
  of Phase 9, so the deletion belongs there too. Nothing is that old before launch. (Phase 5)
- Publishing waits for Redis if it is down, because the job queue waits to reconnect. The app tries again and the
  post is safe, but the wait should be short. Look at this in the Phase 10 load and failure tests. (Phase 5)
- Search for startups by name, sector, stage and city, as in Sanath's build. plan.md has no search screen for
  investors, so this needs a founder decision. (Phase 5)
- A light vibration on swipe and send, as in Sanath's build. (Phase 5)
