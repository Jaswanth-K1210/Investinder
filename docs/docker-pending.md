# Pending Docker

Checks that light local replacements cannot prove. An item leaves this list only when it has run
against real services, in GitHub Actions or in local Docker, and the result was seen.

| Phase | Check                                                                               | Why the light version is not enough                                                 | CI result                                                                                                                                |
| ----- | ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| 3     | Multipart upload, signed part addresses and deletion on a real S3-compatible server | Tested with a local folder and by reading the signed address, not with an S3 server | Not run in CI                                                                                                                            |
| 3     | Two publishes of the same startup at the same moment, with copy detection           | PGlite has one connection, so nothing really runs at the same time                  | Not proved                                                                                                                               |
| 3     | Delayed and repeated jobs with real BullMQ timing (`check-*` and `posts.sweep`)     | The in-memory queue uses the test clock                                             | Delayed jobs and a stopped worker PASSED in CI for streaks (`apps/worker/src/streaks.integration.test.ts`). Repeated jobs are not proved |
