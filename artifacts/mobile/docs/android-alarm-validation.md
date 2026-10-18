# Android alarm validation matrix

The native path must be tested in a release/dev-client build (Expo Go cannot
load the generated Kotlin module).

| Scenario | Expected result |
| --- | --- |
| Android 12+ with screen off | AlarmManager wakes the device; full-screen alarm page opens when full-screen access is allowed. |
| Full-screen access denied | High-priority heads-up alarm notification remains visible; opening it routes to `alarm-ringing` with the exact alarm ID. |
| Notification permission denied | Scheduling fails explicitly and the app keeps the alarm unscheduled. |
| Doze / battery idle | `setExactAndAllowWhileIdle` delivers the alarm; OEM battery restrictions may still delay playback. |
| Device reboot | Non-exported `BootReceiver` reads native persisted rows, discards past one-time rows, and advances weekly rows to the next local occurrence. |
| Selected weekday / midnight rollover | Receiver schedules only the main alarm's next same-weekday wall-clock occurrence. Retired ten-minute follow-ups are removed and ignored. |
| DND / silent mode | Alarm audio uses `USAGE_ALARM`; device DND policy and alarm-volume settings remain user-controlled platform limits. |
| Secure keyguard | Full-screen UI can appear over the lock screen. Sliding or dismissing invokes Android's normal keyguard/passcode flow before the challenge is revealed; Bible Wake never bypasses device security. |
| Process restart while ringing | Existing service player is released before a replacement starts; `stop` releases focus, vibration, notification, and foreground service state. |

OEMs can impose additional background or DND policies. Those limitations
cannot be overridden by an app and should be recorded with the device model and
Android build when reporting a failure.

## Validation completed in this workspace

- Expo prebuild completed from a clean Android directory and generated the
  permission, receiver, service, native module, sound resources, and
  alarm-scoped activity changes.
- TypeScript validation passed.
- Nine deterministic Android alarm tests passed, covering local repeat
  calculation, sound resolution, denied capabilities, missing native
  scheduling, cold-launch identity, one-shot consumption, preview isolation,
  and idempotent challenge completion.
- Config-plugin JavaScript syntax and whitespace validation passed.

## Device validation still required for each release candidate

This workspace does not provide an Android SDK, emulator, secure keyguard, Doze,
DND, or reboot controls, so the scenarios in the matrix above cannot be
truthfully marked as device-tested here. Run the matrix on physical or emulator
targets for the oldest supported Android version and current Android before
uploading the release candidate. Record device model, Android build, result, and
any OEM-specific limitation for every row.