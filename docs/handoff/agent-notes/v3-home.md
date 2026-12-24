# V3 Home and weekly goal: hand-over (2026-12-24)

| PR | What | State |
|---|---|---|
| #126 | Weekly goal on the server: migration 028, settlement 1.9.0 | green, waiting for A0. **028 not applied** |
| #131 | Home V3, H01 to H08 | green, waiting for A0 |
| branch `claude/v3-goals` | Weekly goal and Daily routine screens (B03, B04, B06) | written; no PR until #126 and #131 are merged |

## How Home decides
`planHome()` in `lib/home/homeV3.ts` is pure: input in, title, primary card, rows, tracker and bottom card out.
`features/home/HomeToday.tsx` puts it into words, `app/(tabs)/index.tsx` gathers the data. `/dev/home?state=h01`..`h08`
draws every state with sample data.

## To finish `claude/v3-goals`
1. Merge `origin/main` once #126 and #131 are in. `common.json` conflicts at the end of the file: keep both `homeV3` and `goals`.
2. In `app/(tabs)/index.tsx`, pass `readWeeklyGoal(home?.weeklyGoal)` to `planHome` and `HomeToday` (both get `weekly: null` today),
   and open `me.goals` with `?panel=weekly`.
3. Remove `TodayInTheWord` from `features/home/HomeV2Parts.tsx`; the goals screen was its last user.
4. Add the goal panels to `/dev/home` (`?goals=list|weekly|routine`).
The local branch `v3-goals-integrated` has all four steps done and passes typecheck and lint.

## Open
- Nothing sends a `missed` alarm outcome to the server, so "Missed today" never shows for a slept-through alarm.
- "Start confession" opens the Confess tab. If Confess offers a route that starts or resumes its session, link Home to it.
- The daily routine is stored on the device only.

## Not verified
Real account data, a device, large system text, a screen reader, saving a goal against a server that has 028.

## Preview on a busy machine
Metro can fail with "Failed to start watch mode" and serve a blank page. Start it with `CI=1` (no file watching).
