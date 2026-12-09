# Backend tests (BW-G2-01)

Two kinds, for the migrations in `../migrations/` (012 onward):

- **`*.test.mjs`**: Node tests that run in CI with the rest of the app (`pnpm --filter @workspace/mobile test`).
  They check generated seed files against the fixtures and the pure logic shared with the SQL.
- **`sql/*.test.sql`**: checks run against the NEW Supabase project (`jxyevrzlzyekmbqyiloq`) through the
  Supabase MCP `execute_sql`, or with `psql` as the `postgres` role. Each `do` block raises `FAIL: …` on
  failure. Blocks that write end by raising a sentinel, or run in a transaction that rolls back, so a run
  leaves no data behind. Each PR description records the run.

## The content seed

`../seed/build-content-seed.mjs` builds the content seed migration from the eBible.org `engwebp` USFM
files and `fixtures/content/*.json` (D-008: Scripture is never typed). See the script header for the
command. Adding a unit means adding its fixture and generating a new seed migration; seeded verse text
is never edited by hand.
