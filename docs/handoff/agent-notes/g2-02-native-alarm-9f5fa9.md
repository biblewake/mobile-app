# A3 native alarm: BW-G2-02 status (2026-12-09, resumed session)

Parts:
- 1/4 #35 JS layer: merged.
- 2/4 #38 Android engine: MERGED (632c835) with #39 as one Android batch; A0 is building the APK from C:\dev\biblewake.
- 3/4 #41 iOS expo-alarm-kit patch: OPEN, green, needs the EAS iPhone build.
- 4/4 #44 stop path: merged.
- Device checklist: docs/dev/ALARM_DEVICE_CHECKLIST.md (in #38), run with the founder in G3.

Local verification recipe (Windows), still valid:
- Kotlin math: KOTLINC = Android Studio plugins/Kotlin/kotlinc/bin/kotlinc.bat, JAVA_HOME = its jbr; `node scripts/test-alarm-kotlin.mjs` in artifacts/mobile.
- Compile: `CI=1 npx expo prebuild --clean --platform android --no-install`, `git checkout package.json`, then `cd android && ./gradlew.bat :app:compileDebugKotlin` with ANDROID_HOME=%LOCALAPPDATA%\Android\Sdk. Run `./gradlew.bat --stop` afterwards.

assembleDebug (APK) gotcha: from a `.claude\worktrees\...` folder it fails in react-native-screens / react-native-worklets CMake ("build.ninja still dirty"), because object paths hit 259 chars (CMake limit 250). A `subst` drive did not help. From C:\dev\biblewake the paths are about 214, so build the APK there. Not yet verified end to end on this PC.

Merge order: #38 and #41 are independent; either can merge first. #38 needs A5's app/alarm/ringing.tsx (already on main).
