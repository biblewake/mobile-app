# A3 Alarms Home V2 — 2026-12-13

Draft PR #108 on `codex/g35-alarms-home` incorporates Claude's 94b917b and Journey #106.
Implementation through e815c82. The 12 focused tests passed, including A0's configuration retry regression.
See PR checks for full mobile, database, integration and Kotlin results.

The list uses saved alarms for guest and signed-in users, with native confirmation for the next wake-up.
Guest iOS alarms outside the native bridge stay unverified. Failed scheduling leaves controls accessible.
Retries use the existing platform schedulers, skip confirmed snoozes and disabled alarms, and preserve
the warning on failure. Test links are native-only. No changes to ringing, editor, native code or schema.

Eight earlier muted gallery captures are in `docs/design/redesign/evidence/alarms-home`. The compact
layout, warning controls and actual device behavior still need visual/device verification. Recheck the
silent development gallery at `/dev/alarms-home`, including the permission, scheduling and stale states.
Never preview ringing on web. After independent review and merge, resume the editor screens on a fresh
branch from main, covering Figma 37, 39–44 and troubleshooting 49.
