# A3 alarm editor — 2026-12-13

Draft PR #112 on `codex/g35-alarm-editor`. The full-screen editor (f2ccdf2) uses the existing
alarm provider and AlarmSafeModal. My Scriptures links (c76f514) set a path only for new Scripture
alarms. The final review keeps the requested path until the corresponding seeded content arrives.
Unknown links require manual passage selection. Both URL parameters clear after consumption.

The full mobile suite passed 982 tests during development. Four CI checks passed on c76f514.
See the latest CI head for the final path handling. Muted offline web evidence is at
`docs/design/g35-alarm-editor/create.png` (512 × 1040, no credentials or persistence).
The proof route is development-only. Neither ringing nor a test alarm was previewed.

The app stores one fixed passage and the contract's snooze duration. No dynamic pathway binding
or per-alarm snooze overrides are implied. A0 should review the save/retry, linked passage and
audio cleanup paths before merge. Device validation remains for wheel gestures, keyboard, preview
audio interruption and real scheduling. Troubleshooting (49) and ringing (45–48) remain separate.
