# A3 native alarm: BW-G2-02 hand-over (2026-12-09)

PRs (each off main):
- #35 merged: JS NativeAlarmModule in features/alarm/ (index.ts exports `nativeAlarm`, `alarmBridgeKind()`, `legacyAlarmToSpec`, `occurrenceIdFor`).
- #38 Android engine (needs a build): Kotlin in artifacts/mobile/plugins/kotlin/alarm/ (NOT plugins/android/: `android/` is ignored by .gitignore and .easignore at any depth). Adds the CI job `android-alarm-math`. Includes docs/dev/ALARM_DEVICE_CHECKLIST.md and the alarm contract 1.0.1 (deep link `biblewake://alarm/ringing`).
- #41 iOS patch (needs a build): patches/expo-alarm-kit@0.1.11.patch. Swift is not compiled anywhere before EAS; lib/alarm/alarmKitPatch.test.mjs checks names against the bridge.
- #44 stop path (JS only): offline cold-start todo removed; stop before unlock.

For A5 / the root layout:
- Alarm flow: `nativeAlarm.getRinging()` + `nativeAlarm.addListener()` (ringing/stopped/snoozed/missed/reconciled). Stop with `nativeAlarm.stop({ reason })`; it never rejects.
- Android opens `biblewake://alarm/ringing?alarmId&occurrenceId&scheduledForUtc&kind&type=verse&nativeOccurrence=true`. Old builds opened `biblewake://alarm-ringing?...`.
- iOS has no URL: AlarmKit's launch payload (legacy _layout → /alarm-ringing with fromAlarmKit). The iOS bridge reconciles on each foreground (lib/backgroundAlarmCheck.ts).

Local verification recipe (Windows):
- Kotlin math: set KOTLINC to Android Studio's plugins/Kotlin/kotlinc/bin/kotlinc.bat and JAVA_HOME to its jbr, then run `node scripts/test-alarm-kotlin.mjs` from artifacts/mobile.
- Full Android compile: `CI=1 npx expo prebuild --clean --platform android --no-install`, then `cd android && ./gradlew :app:compileDebugKotlin` with ANDROID_HOME=%LOCALAPPDATA%\Android\Sdk. Prebuild rewrites package.json (adds expo/react/react-native to dependencies): `git checkout package.json` after.

Open product question for A0: legacy wake-up checks keep the alarm ringing during the checks (D-003 says reward, not enforce).
