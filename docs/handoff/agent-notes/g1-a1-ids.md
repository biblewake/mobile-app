# A1 IDs contract (PR #9, draft) — quick reference for other G1 teams

- Content: `rooted-in-the-word/unit-01/jhn-3-16` (passage slug = lowercase USFM book + chapter + verse[-endVerse]).
- Scheduled alarm occurrence id = uuidv5(ns `eb40ead3-8726-463a-9aef-06a1deff547e`, `<lower alarmId>|<YYYY-MM-DDTHH:MM:00Z>`), planned fire time in UTC. Snooze keeps the id. Vectors: `ALARM_OCCURRENCE_TEST_VECTORS` in artifacts/mobile/lib/contracts/ids.ts.
- Test ring: random UUIDv4, kind "test"; never rewarded.
- Alarm id, activity session id, installation id: device UUIDv4.
- User id never in URLs/deep links/logs. Deep link for ringing screen carries occurrenceId + alarmId + scheduledForUtc.
- Import types with `import type { ... } from "./ids"` (no value imports across contract files: Node type stripping can't resolve extensionless).
- mobile `test` script: `node --test lib/*.test.mjs lib/contracts/*.test.mjs`.

## A1 G1 status (2026-12-08)
- #9 IDs (merged), #12 content schema + Unit 1 fixture (merged), #17 reward settlement + streak rules (merged), #18 event dictionary (open).
- Settlement RPCs: settle_alarm_recital / settle_lesson / settle_review / settle_confession / settle_adventure_step; response has balances, streak, companion.growthStage, milestones. Client shows "pending", never a guess.
- Streak: server-only writer, local day from device IANA zone at completion, provisional grace 1 day/month.
- Events: alarm_stopped.stop_reason is type-locked to alarm.ts StopReason; distinct_id = users.analytics_id.
- G2 A1 follow-ups: apply the draft SQL as migrations; seed bible_verses from engwebp USFM (curly quotes); port computeStreak to SQL with a parity test; retire client writes to streaks/wake_history/verse_stats.
