# A3 native alarm: hand-over (BW-G0-04 and BW-G1-05 done)

Merged: #3 (stop-path tests, dev builds), #6, #7 (root .easignore), #13 (native alarm contract).

For the G2 native alarm session:
- Contract: docs/contracts/native-alarm.md. §10 lists the gaps between today's native code and the contract: Android notification Stop action and ring timeout, extra boot and time broadcasts, device-protected storage, duplicate schedule rows, hashCode request codes, hard-coded English notification text; iOS has no alerting, stop or snooze state in expo-alarm-kit; below iOS 26 nothing is scheduled.
- lib/contracts/alarm.fake.mjs is a reusable fake NativeAlarmModule for screen tests.
- Remove the 3 `todo` markers in lib/alarmStopPath.test.mjs once the ringing screen and gate follow the contract.
- Native UUIDv5: Kotlin MessageDigest SHA-1 (not UUID.nameUUIDFromBytes), Swift CryptoKit.Insecure.SHA1; must pass ALARM_OCCURRENCE_TEST_VECTORS.
- Q1 (iOS below 26) is with the founder.

Builds and EAS:
- Dev builds installed. Android build 9bae9e10 (APK); iOS build a39ca957, ad hoc profile N98X3JA6M3, iPhone registered.
- The EAS `development` environment now has its own EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY for the new project, plaintext. Preview and production still point at the old project.
- Stale: docs/dev/DEV_BUILDS.md still says EAS stores no Supabase values for development. Fix it in a one-line PR.
- `gh pr merge --delete-branch` also removed this session's worktree, and its shell fell back to C:\dev\biblewake (A0's main checkout). Don't merge with --delete-branch while a session still uses the branch's worktree.
