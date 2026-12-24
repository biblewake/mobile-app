# V3 Confess

## PR 1: home and guided session (`claude/v3-confess-5f5559`)

- `lib/learn/confessionDay.ts` holds the rules. `confirmed` (settled today on the server) and `waiting`
  (queued on this device) are separate sets. Waiting items are never asked for again and never counted.
- `features/confess/confessDay.ts` reads today's settled rows, keeps a copy per account for an offline
  restart, and refreshes on focus, foreground, midnight and every settlement.
- `features/confess/ConfessionFlow.tsx` is the session. The tab passes `more` (items after the first) and
  `before` (items already finished today). A direct link is still one passage.
- One settlement per item through the unchanged `settle_confession`. After 6 seconds without an answer the
  item is shown as waiting; the queue already has it.
- The day is only claimed from the settled response's streak (`dayCredit`).
- `confessDaily.*` strings the new screens don't use are left in place. Remove them after PR 2.

Not verified on a device: VoiceOver order, large text, Android back, a real offline queue.

## PR 2: session celebration (`claude/v3-confess-celebration`)

- `SessionComplete.tsx` uses the shared `Celebration` once every item is confirmed. `sessionDay` picks C01 (this
  session made the day count) or C02 (the day already counted). It never claims a streak.
- The event id is the last item's activity session id, remembered with `markCelebrated`.
