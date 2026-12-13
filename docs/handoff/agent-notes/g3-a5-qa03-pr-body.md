## Summary
QA-03 (P0) from `docs/qa/RELEASE_AUDIT_G3.md`: the legacy client reward writers were still live alongside settlement, the "two streak writers" bug. **Settlement is now the only writer of streaks and stats** (streak contract rule 1). JS only.

**Removed writers:**
- `components/recital/RecitalFlow.tsx`: no `recordWakeEvent` (which wrote `wake_history`, `verse_stats` and `streaks`) and no local `incrementStreak`.
  - The streak celebration now shows **the streak the server settled for this recital** (`outcome.response.streak.current`), waiting at most 1.5 s. Offline or slow, it is skipped rather than showing a guess.
  - A test ring never counts.
  - The rating prompt's milestone uses the settled number.
- `context/AlarmContext.tsx`: the UTC-dated local streak (`toISOString().split("T")[0]`) is gone, with its decay, both `streaks` upserts, the `wake_history` week read and the AsyncStorage streak keys. It now manages alarms only.
- `context/AuthContext.tsx`: the local-data migration moves alarms only and no longer upserts a local streak.
- Deleted `hooks/useInsightsData.ts` and the writers in `lib/wakeHistory.ts` (`pickRandomVerseBackground` stays).

**Server reads** (`features/progress/serverProgress.ts`):
- `get_streak()`: current, longest and total Scripture days
- `user_daily_activity`: this week's active days, for the week row
- `alarm_insight_summary`: alarms rung, recitals passed and the success rate, bounded to 0..1 and shown as a whole percent, never over 100
- loads on focus and again when a settlement lands; keeps the last good values offline

**Me → Progress** (`app/(tabs)/me/progress.tsx`), rebuilt in the v2 style:
- the streak card with the week row
- the morning-alarms card
- the passages card, with each passage's state (Learning or Mastered) from the learning history
- signed out, an empty state with one next step
- now in the i18n lint, which also clears Progress's hard-coded strings from QA-06

**StreakCelebration:** the week dots come from the server's active days.

This unblocks QA-04 (migration 025, revoking client writes on the three tables), which follows as its own PR.

## Tests
- New `lib/legacyWriters.test.mjs`: no app `.ts`/`.tsx` writes (insert, upsert, update, delete) `streaks`, `wake_history` or `verse_stats`; Progress reads the server, not `useAlarms` or `useInsightsData`.
- New `lib/progress/week.test.mjs`: the Sunday-to-Saturday week across month and year ends; active days to indices; the percent bounded to 0..100.
- `lib/alarmRecital.test.mjs`: the flow writes no legacy history or streak, and no transcript leaves it.
- `typecheck`; `test` 868 pass; lint 0 errors.

## Evidence
Me → Progress signed out (web): the honest empty state.

<img src="https://github.com/biblewake/mobile-app/blob/claude/g3-qa03-legacy-writers/docs/design/g3/progress-signed-out.jpg?raw=true" width="200">

I couldn't capture the signed-in view, because that needs an account and I don't create users from web previews. It needs a check on a device after one settled activity. No ringing screen was opened; the server is stopped.

## Test plan
- [x] Unit and guard tests above
- [ ] Device: after a scheduled alarm recital passes, the celebration shows the server streak, and Progress shows the same streak as Home's pill
- [ ] Device, offline: the recital still finishes, and the celebration is skipped

🤖 Generated with [Claude Code](https://claude.com/claude-code)
