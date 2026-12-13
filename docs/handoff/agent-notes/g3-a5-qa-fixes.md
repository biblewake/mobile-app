# A5 (G3) state at the coordinator hand-off, 2026-12-10

All three QA fixes are built, tested and pushed, each on a fresh branch from main. **No PR existed at the hand-off**: GitHub returned HTTP 500 on every pull request create (GraphQL and REST, even a one-line body). Two background retries in the A5 session open them once GitHub recovers. If they gave up, open them by hand with the bodies below.

| Fix | Branch | Head | Tests | PR body draft |
|---|---|---|---|---|
| QA-03 legacy streak writers retired; Me → Progress on the server | `claude/g3-qa03-legacy-writers` | c72cb88 | 868 pass, lint 0 errors | `g3-a5-qa03-pr-body.md` (next to this file) |
| QA-12 the dove reacts to settlements | `claude/g3-qa12-dove-reacts` | (latest on branch) | 871 pass | `g3-a5-qa12-pr-body.md` |
| QA-04 (+QA-09) migration 025: legacy tables read-only to clients, drop `wake_history.recital_transcript` | `claude/g3-qa04-revoke-legacy-writes` | 563e4c8 | SQL test 025 (begin…rollback), runs in CI's Postgres job | `g3-a5-qa04-pr-body.md` |

Scratchpad: `C:\Users\tinot\AppData\Local\Temp\claude\s\866449407145\scratchpad\` (may be cleared on reboot; the commit messages carry the same summary).

## Order and rules
- **QA-04 merges after QA-03.** Otherwise the legacy client writers hit the revoked grants.
- **Do not apply migration 025** until the new A0 has merged QA-03 and then QA-04. Then: `apply_migration` on the NEW project only (`jxyevrzlzyekmbqyiloq`, D-010), run `supabase/tests/sql/025_revoke_legacy_writes.test.sql` there (it is already begin…rollback), and check the security advisors.
- QA-12 is independent of the other two.
- A5 merges nothing.

## Notes for review
- **QA-03:** the recital's streak celebration shows `outcome.response.streak.current` from the settled alarm recital. It waits at most 1.5 s, and is skipped offline or when slow, instead of showing a local guess. The signed-in Progress view needs a device check (web previews never create users).
- **QA-12:** adds `activityType` to the settlement queue's `settled` event (additive), so a confession only nods. Flights (`adventure_step`) are left to the flight code.
- **QA-04:** `delete_user()` is SECURITY DEFINER, so account deletion still clears the rows. `lib/database.types.ts` drops the `recital_transcript` lines.

## Earlier open work
- #81 (Developer links in Me → Settings, dev builds only): open, green, independent.

## Update: PRs opened
- QA-03: https://github.com/biblewake/mobile-app/pull/93
- QA-12: https://github.com/biblewake/mobile-app/pull/94
- QA-04: still being retried in the background (opens as soon as GitHub accepts it).
