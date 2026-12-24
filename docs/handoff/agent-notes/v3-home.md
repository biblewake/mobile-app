# V3 Home and weekly goal: hand-over (2026-12-24)

| PR | What | State |
|---|---|---|
| #126 | Weekly goal on the server: migration 028, settlement 1.9.0 | merged, 028 applied |
| #131 | Home V3, H01 to H08 | merged |
| `claude/v3-goals` | Weekly goal and Daily routine screens (B03, B04, B06), goal card on Home | open PR |

## How Home decides
`planHome()` in `lib/home/homeV3.ts` is pure: input in, title, primary card, rows, tracker and bottom card out.
`features/home/HomeToday.tsx` puts it into words, `app/(tabs)/index.tsx` gathers the data. `/dev/home?state=h01`..`h08`
draws every state with sample data.

## Open
- Nothing sends a `missed` alarm outcome to the server, so "Missed today" never shows for a slept-through alarm.
- "Start confession" opens the Confess tab. If Confess offers a route that starts or resumes its session, link Home to it.
- The daily routine is stored on the device only.

## Not verified
Real account data, a device, large system text, a screen reader.

## Preview on a busy machine
Metro can fail with "Failed to start watch mode" and serve a blank page. Start it with `CI=1` (no file watching).
