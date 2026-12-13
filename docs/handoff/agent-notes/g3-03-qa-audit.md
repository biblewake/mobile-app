# BW-G3-03 (A8 QA): hand-over note, 2026-12-10

- **PR #83:** loop integration tests. https://github.com/biblewake/mobile-app/pull/83 (CI 4/4 green, including the new "Loop integration (real SQL)" job)
- **PR #84:** release audit `docs/qa/RELEASE_AUDIT_G3.md`. https://github.com/biblewake/mobile-app/pull/84 (docs only)
- The full gap table (QA-01..QA-13, with severity, file references and suggested owners) is in the audit doc.
- Use the CI Postgres to test SQL from now on: `supabase/tests/ci/db.mjs setup | sql-tests`. Migrations 001–023 load into plain Postgres through `supabase/tests/ci/supabase-shim.sql`. Locally, set `BW_PG_DOCKER=<container>`.
- Fixing QA-12 (the app sending companion events for settlements): `reactionPlan()` in `supabase/tests/loop-integration.mjs` is the reference. Key it on the queue's `firstDelivery`, not on `replayed`.
- QA-04 (revoking the legacy table writes) must wait until QA-03 removes the client writers.
