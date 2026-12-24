# V3 Alarms (A3), 2026-12-24

| PR | Contents | Branch |
|---|---|---|
| #127 | Alarms home (A01 to A04) | `claude/v3-alarms-e41eb6` |
| #128 | Editor (B01 to B13, E06) | `claude/v3-alarm-editor` |
| #133 | Checks, recital, results (C02 to C10, D01, D02, D04, D06) | `claude/v3-alarm-recital` |
| #135 | Reliability, access, test finished (E01, E02, E04, E05, E07) | `claude/v3-alarm-reliability` |

## Next
1. **E03, missed alarm.** Start after #127 merges, because its entry sits on Alarms home. Only Android reports a `missed` event, and the first listener acknowledges it, so it must be stored by a listener mounted at the root (`features/alarm/useNativeRingingSession.ts`). AlarmKit reports nothing. Show it only while the server says today is still open (`fetchHomeState`).
2. **Deleting an alarm hides failures.** `AlarmContext.deleteAlarm` ignores a failed native cancel, so a deleted alarm could still ring. E06 asks for an explicit error. It needs a change in `context/AlarmContext.tsx`.
3. **Alarm ids.** `AlarmContext.generateId()` makes ids AlarmKit refuses. #127 works around it on the Alarms tab; the fallback after a failed cloud save still has it.
4. After #127 and #128 merge, "Add alarm" can open the editor directly: the type is chosen in Options.

## Left out, and what it takes
- Follow my pathway: a column on `alarms`, learning progress saved on the phone, and a pick before each ring that falls back to the last passage. `pickAlarmPassage` already chooses.
- Snooze choices: a column on `alarms`, and passing it in `legacyAlarmToSpec`.
- Memory recitals toward mastery: they settle with `scripture: null`. They would need the passage path and content version.

## Rules worth keeping
- Results never live under `/alarm`: the root layout would not open a second ring over them.
- `Celebration` decides once, on mount, whether to move. Mount it after the alarm session has ended.
- Stop stays visible during the snooze caption. `ringingScreen.test.mjs` checks it.

## Not verified on a phone
Everything native: scheduling, permission pages, the ring to result path, a second alarm during a recital or on the result, and the layout of the check and recital screens, which were never rendered.
