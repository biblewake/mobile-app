# V3 Alarms (A3), 2026-12-24

| PR | Contents | Branch |
|---|---|---|
| #127 | Alarms home (A01 to A04) | `claude/v3-alarms-e41eb6` |
| #128 | Editor (B01 to B13, E06) | `claude/v3-alarm-editor` |
| #133 | Checks, recital, results (C02 to C10, D01, D02, D04, D06) | `claude/v3-alarm-recital` |
| #135 | Reliability, access, test finished (E01, E02, E04, E05, E07) | `claude/v3-alarm-reliability` |

## Second round (2026-12-24)

| PR | Contents |
|---|---|
| #139 | Delete succeeds only when the phone confirms it; ids are always UUIDs |
| #140 | Alarm recitals settle with their passage (D-043) |
| #142 | Missed alarm (E03) |

## Next
1. **Signing in can leave old alarms armed.** `AuthContext.migrateLocalDataToSupabase` copies alarms under new ids and nothing cancels the old ones, so one could ring twice and not be listed. Insert each row with its existing id when that is a UUID.
2. **Signing out cancels nothing.** `nativeAlarm.cancelAll("signed-out")` has no caller, although the alarm contract (Q5) asks for it. An expired session must not trigger it.
3. An alarm saved locally after a failed cloud save leaves the list on the next load while the phone still holds it.
4. "Add alarm" can open the editor directly: the type is chosen in Options.
5. Pathway and snooze: see `v3-alarms-pathway-and-snooze.md`.
6. Phone checks: `docs/qa/V3_ALARM_DEVICE_CHECKS.md`.

## Rules worth keeping
- Results never live under `/alarm`: the root layout would not open a second ring over them.
- `Celebration` decides once, on mount, whether to move. Mount it after the alarm session has ended.
- Stop stays visible during the snooze caption. `ringingScreen.test.mjs` checks it.

## Not verified on a phone
Everything native: scheduling, permission pages, the ring to result path, a second alarm during a recital or on the result, and the layout of the check and recital screens, which were never rendered.
