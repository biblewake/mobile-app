# BW-G2-03 (A5 app shell) hand-over

PRs: #31 theme + components/ui (merged), #37 root layout on resolveRootLayer (merged), #42 design tokens 1.2.0 v2 palette (merged), #45 four tabs (open).

For later G2 work:
- components/ui: Button (press lip), Card, Chip, Pill, ProgressBar, ProgressRing, Sheet, EmptyState, Screen, Text; useTheme() over tokens.ts. Dev gallery at /dev/ui-kit (dev builds only).
- Root gate: lib/rootGate.ts (planRootGate on resolveRootLayer). Alarm flow store: features/shell/alarmSession.ts. A3's getRinging() can call beginAlarmRinging(params); the new ringing screen can use useAlarmLayerScreen.
- Incoming links: lib/incomingLink.ts (pure, tested). The legacy biblewake://alarm-ringing?... URL from installed Android builds is handled before parseDeepLink; lib/incomingLink.test.mjs reads withBootReceiver.js and fails if that URL changes. app/alarm/ringing.tsx hands contract rings to the legacy screen until A3's screen replaces it.
- A3: MainActivity sets show-when-locked only for host "alarm-ringing"; the contract URL host is "alarm".
- EXPO_PUBLIC_DEV_GATES=on turns the real gates on in dev builds.
- NEVER open the ringing screen in a web preview: it plays the alarm out loud on the founder's laptop (happened 2026-12-09).
- Typed routes: delete artifacts/mobile/.expo/types if typecheck shows stale route errors after switching branches.
- Placeholders waiting for BW-G2-07: Home body, Learn path, unit, Me journal/companion/alarm help. Me → Progress and Settings are the legacy screens.
