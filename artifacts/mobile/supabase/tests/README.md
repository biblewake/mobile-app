# Backend tests (BW-G2-01)

Two kinds, for the migrations in `../migrations/` (012 onward):

- **`*.test.mjs`**: Node tests that run in CI with the rest of the app (`pnpm --filter @workspace/mobile test`).
  They check generated seed files against the fixtures and the pure logic shared with the SQL.
- **`sql/*.test.sql`**: checks run against the NEW Supabase project (`jxyevrzlzyekmbqyiloq`) through the
  Supabase MCP `execute_sql`, or with `psql` as the `postgres` role. Each `do` block raises `FAIL: …` on
  failure. **Test data never commits, even on the NEW project:** a file that writes runs as one call that
  opens with `begin;` and ends with `rollback;` (both are in the file, so send it whole), or its writes sit
  in a block that ends by raising a sentinel. Each PR description records the run.

## The content seed

`../seed/build-content-seed.mjs` builds the content seed migration from the eBible.org `engwebp` USFM
files and `fixtures/content/*.json` (D-008: Scripture is never typed). See the script header for the
command. Adding a unit means adding its fixture and generating a new seed migration; seeded verse text
is never edited by hand.

## The full loop in CI (BW-G3-03)

The `loop-integration` job in `.github/workflows/ci.yml` loads `ci/supabase-shim.sql` (roles, `auth.uid()`,
`extensions`, Supabase's default grants) and migrations 001–023 into a throwaway Postgres 17, runs every
`sql/*.test.sql`, then `loop-integration.mjs`: the app's real settlement queue sends real requests to the
`settle_*` functions, and `get_home_state()` feeds Home (goal rings, flight chip, next step) and the companion
machine. Migration 024 and its test need pg_cron, pg_net and Vault, so they run on the NEW project only.

Locally, with Docker:

```sh
docker run -d --name bw-pg -e POSTGRES_PASSWORD=postgres postgres:17
BW_PG_DOCKER=bw-pg node supabase/tests/ci/db.mjs setup
BW_PG_DOCKER=bw-pg node supabase/tests/ci/db.mjs sql-tests
BW_PG_DOCKER=bw-pg node supabase/tests/loop-integration.mjs
```
