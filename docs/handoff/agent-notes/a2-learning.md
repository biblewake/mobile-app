# A2 (learning) state — 2026-12-12, after G3.5 Journey

Worktree: `C:\dev\biblewake\.claude\worktrees\adoring-perlman-197860` (shared over time with the other A0 profile; use git as the truth). Currently on `claude/companion-escapes` (PR #103, open, CI green); cut a fresh branch off origin/main for any new work.

## Done and merged
- BW-G2-05 (scorer, exercise engine, scheduler): #54, #58 (migration 021 mastery bonuses, settlement 1.5.0).
- BW-G2-08: content loading #59 (events 1.3.0 `content_bundle_rejected`), get_learning_history #62 (migration 022, settlement 1.6.0), lesson + review #71, confession #75, alarm recital on the new scorer #79 (verseMatch.ts and the 0.70 retired).
- **QA-05 (P0) done: #87 merged (bc841df).** Alarm verses come only from the seeded `engwebp` passages, labelled WEB. NIV list, verse service, AI lookup/suggest and `supabase/functions/verses` removed; the deploy run deleted the `verses` function from jxyevrzlzyekmbqyiloq (A0 confirmed `list_edge_functions` no longer shows it).
  - Merged main (QA-02 #92, QA-03 #93, #86): main's AlarmEditSheet / RecitalFlow / AlarmContext kept, PR's verse changes reapplied on top.
  - Reviewer follow-ups: `useAlarmVerseChoices()` refreshes the editor's choices when the content store changes; the form resets only on open / alarm change (a bundle landing mid-edit only refreshes the chosen passage's text). Deleted dead `components/onboarding/content.ts` (old KJV/NIV/ESV question).
  - Evidence: 890/890 tests, tsc clean, lint 0 errors, CI 4/4 green. Ringing screen never opened in a preview.
- **G3.5 Journey backend (D-031, D-033): #101 squash-merged (9ab12b1).** Migration 026: `journey_milestones` (Ark: signs_of_hope 3 / land_in_sight +4 = 7 / place_to_rest +7 = 14 days, collectibles leaf / white-feather / golden-drop), `user_journey_milestones`, awarded in `settle_core` step 6c (idempotent, catch-up, no claim), `get_journey()`, `get_home_state().journey`. Migration 027: outbox event `journey_milestone_reached`. Contracts: settlement 1.8.0, events 1.4.0, flight 1.2.0 (deprecated), companion 2.0.3. Flight/energy/intro untouched and not required.
- Companion name rule invisible characters escaped (U+200C/U+200D/U+FE0F/U+20E3): #103 open, CI 4/4 green, waiting for A0 to merge.

## Open follow-ups (not mine unless assigned)
- A3: alarms scheduled before QA-05 keep their old notification text until saved or toggled again (one-time reschedule would fix it).
- Journey milestone title keys are placeholders: founder copy needed.
- Retire flights/energy in a later migration once the client stops calling them.
- A1: `users.preferred_translation` is unused (AuthContext only selects it); drop it in a later migration.

## Not doing until the coordinator says so
- Stopped. Next: Phase 2 Memorize work (A0 will assign). Not merging anything; no new migrations without asking (check `list_migrations` for the next number).
