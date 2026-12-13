# BW-G2-01 backend: hand-over (A1, 2026-12-09)

PRs: #30 (content and seed), #33 (streak engine and parity CI), #36 (settlement core), #40 (companions and flights), #43 (analytics outbox), #47 (generated types), #50 (settlement 1.3.0: serverNowUtc and get_home_state), #51 (BW-G2-10 client module).
Migrations 012–019 are applied to the NEW project jxyevrzlzyekmbqyiloq and saved in artifacts/mobile/supabase/migrations/.

## RPCs (call `supabase.rpc(name, { request })`; bodies are the lib/contracts types)
- settle_alarm_recital / settle_lesson / settle_review / settle_confession / settle_adventure_step: SettlementRequest in, SettlementResponse out. A rejection is a normal return (`status: "rejected"`), never a thrown error. Retry only `not_authenticated` and `server_error`.
- get_streak(): StreakState. set_time_zone({ timeZone, observedAtUtc }): StreakState.
- set_companion_name({ name, chosenAtUtc }) and get_companion() (record or null).
- Types: lib/database.types.ts (`SupabaseClient<Database>`). The shared lib/supabase.ts client is still untyped.

## Client module (BW-G2-10, #51): use this instead of calling the RPCs directly
- `import { newActivitySessionId, settle, subscribeSettlement, pendingSettlements, fetchHomeState, useSettlementSync } from "@/features/settlement"`
- `settle(kind, body)` returns settled (play reactions only when `firstDelivery`), rejected, or pending ("saved, syncing"). The queue is durable and retries by itself.
- `fetchHomeState()` returns HomeState: balances, streak, the active flight with in_progress or ready by the server clock, story progress and serverNowUtc.
- `useSettlementSync()` must be mounted once in the root layout (A5).

## Reads clients can do (RLS: own rows only, read-only)
- **Content:** bible_editions, bible_verses, content_pathways/units/passages, and content_unit_versions (the bundle JSON; drafts are visible while the `content_preview` flag is on).
- **Progress:** user_balances, reward_events, activity_settlements, alarm_occurrences, alarm_insight_summary (the bounded rate), user_daily_activity, streak_state, companions.
- **Flights:** adventure_runs, story_milestones, plus story_templates (published, or drafts while `story_preview` is on), story_regions, story_milestone_rules, flight_rules.
- **Config:** settlement_config, reward_rules.
- **users.analytics_id:** use it for Mixpanel identify(). Never use users.id there.

## Not done or for others
- Only the Unit 1 verses are seeded (8 verses). supabase/seed/build-content-seed.mjs builds more from the USFM source plus the fixtures. Seeding the full Bible needs a service-role connection, because MCP can't carry 5 MB.
- verse_mastered, verse_retention_confirmed, unit_completed and pathway_completed are not emitted yet. They wait for A2's mastery rules (G2-08). Settlement has a `reward_events` unique-bonus index ready for them.
- The analytics_outbox sender (Mixpanel import API, service role, `delivered_at is null`) is A7's (G2-09). `platform` is null on server events.
- Before release: turn off `content_preview` and `story_preview`. The founder publishes Unit 1 and the reviewed Ark stories (all seeded as drafts).
- The legacy streaks, wake_history, verse_stats and user_insight_summary are untouched (additive). Client column grants on public.users now cover only the profile columns; time_zone and analytics_id are server-owned.

## Testing conventions
- supabase/tests/sql/*.test.sql: send the whole file through execute_sql. Each file opens with `begin;` and ends with `rollback;`, so test data never commits. private.server_now() honours `bible_wake.test_now`, for direct database sessions only.
- CI: the "Database checks" job runs the streak parity test (322 cases) in a throwaway postgres:17. The Node tests in supabase/tests/ pin the seeds to the fixtures and contracts.
- The Write and Edit tools turn `\uXXXX` escapes into literal characters. Write such lines with Python using chr(92).
