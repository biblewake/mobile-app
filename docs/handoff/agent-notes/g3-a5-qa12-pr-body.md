## Summary
QA-12 (P1) from `docs/qa/RELEASE_AUDIT_G3.md`: no settled activity reached the companion, so the dove never cheered, celebrated a 7-day streak or grew. **Now a settled lesson, review, alarm recital or confession makes the dove react, once per settlement and never before it.** JS only.

- **`lib/companion/settlementReactions.ts`** (pure, tested through the real companion machine), following `reactionPlan()` from #83:
  - **Only the first delivery reacts.** It uses the queue's `firstDelivery`, so a replay never cheers twice, and the machine's seen-sessions list is a second guard.
  - **A milestone celebrates:** a streak milestone, level, mastered verse or finished unit (`activity_settled_milestone`).
  - **Anything else that counted cheers** (`activity_settled`).
  - **A confession only cheers,** a quiet nod that never celebrates (DESIGN_DIRECTION §4.9).
  - **A growth stage reached** sends `growth_stage_changed`, and the dove grows.
  - **Nothing earned gets no reaction:** a test ring, or a repeat past the daily cap.
  - **"Saved, syncing":** one `activity_settlement_pending` per newly queued activity, never a reward reaction while pending.
  - **Flights (`adventure_step`)** are left to the flight code, which already sends their events.
- **`features/companion/settlementReactions.ts`:** subscribes to the settlement queue and sends those events. It is started once from `app/_layout.tsx` next to `useSettlementSync()`. It is a subscription and a store update only, so nothing on the alarm path waits on it; the ringing screen's dove is a still image.
- **`features/settlement/queue.ts`:** the settled queue event now carries the request's `activityType` (an additive field), so a confession can be told apart. Existing listeners are unaffected.

## Tests
- New `lib/companion/settlementReactions.test.mjs`, run through `applyCompanionEvent`:
  - lesson, review and recital cheer
  - milestones celebrate
  - a growth stage gives cheer then grow, and `growthStage` updates
  - a confession never celebrates
  - nothing earned gets nothing
  - only the first delivery reacts, and the same session twice never replays
  - flights are skipped
  - pending sends one "saved, syncing" reaction per new session and no reward reaction
- `typecheck`; `test` 871 pass; lint 0 in changed files

## Test plan
- [x] Unit tests above
- [ ] Device: finish a lesson and the dove cheers on Home; reach a 7-day streak and it celebrates; a growth stage makes it grow; a test alarm does nothing

🤖 Generated with [Claude Code](https://claude.com/claude-code)
