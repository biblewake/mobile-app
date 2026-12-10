# Alarm device checklist (BW-G2-02)

Checks the native alarm contract ([native-alarm.md](../contracts/native-alarm.md)) on real
phones. Run it with the founder in G3, on the Android phone and the iPhone (iOS 26+), on a dev
build that contains the native alarm changes. Each row names the contract section it proves.

The unit tests cover what can run without a phone (ids, DST math, the JS layer, the plugin
output, the Kotlin math on a JVM). This list covers what only a phone can show.

## Before you start

- **Build:** install the dev build that has the native alarm engine (A0 announces it). Android
  is built on the PC ([ANDROID_LOCAL_BUILD.md](ANDROID_LOCAL_BUILD.md), D-025); the iPhone build
  comes from EAS ([DEV_BUILDS.md](DEV_BUILDS.md)).
- **Android, first install of a PC build:** it needs Bible Wake uninstalled first (different
  signing key), which deletes alarms made on the earlier build. Row 4.6 (migration of the old
  alarm store) can only be checked when a build installs over one with the same key.
- **Start the app:** run `npx --yes pnpm@10 start` in `artifacts/mobile`, and open the dev build.
  The app shows `Supabase: NEW` in the terminal banner.
- **Allow everything once:** notifications, alarms & reminders (Android), Alarms (iPhone).
  Some rows below revoke one on purpose.
- **Quick alarms:** in the Alarms tab, create an alarm 2 minutes from now. "Ring" below means:
  wait for that alarm.
- **Logs (Android, optional):** with the phone on USB, `adb logcat -s BibleWakeAlarm` shows the
  engine's warnings.

Write the result in the last column: ✅ pass, ❌ fail (with what happened), or – not run.

## 1. Ringing and stopping (contract §4)

| # | Phone | Steps | Expected | Result |
|---|---|---|---|---|
| 1.1 | Both | Lock the phone. Let an alarm ring. | It rings at the set minute, in silent mode and with a Focus/Do Not Disturb mode on. Android: full-screen alarm or heads-up notification with **Stop** (and **Snooze**). iPhone: the AlarmKit alarm screen. | |
| 1.2 | Android | While it rings, press **Stop** in the notification without opening the app. | Sound and vibration stop at once. The phone stays locked. (§4.4, §4.6) | |
| 1.3 | Android | Let it ring, swipe the app away from Recents, then press **Stop**. (Don't use Force stop: Android itself cancels a force-stopped app's alarms until it is opened again.) | Stops. JS is not running; the native action does it. (§4.4) | |
| 1.4 | iPhone | Let it ring with the app closed (swiped away). Press the system **Stop**. | Stops. The app opens to the recital, or stays closed. (§4.4) | |
| 1.5 | Both | Let it ring and open the app. Use the in-app slide-to-stop. | The ringing screen is on top of everything. Sliding stops the sound before any unlock or recital. (§4.6, §4.7) | |
| 1.6 | Both | Turn on airplane mode and sign out of the app. Let it ring. Stop it in-app and from the system control. | It rings and stops both ways. (§4.1) | |
| 1.7 | Both | Deny the microphone (system settings). Let it ring. | It rings and stops. Only the recital is affected. (§4.9) | |
| 1.8 | Android | Let it ring. Swipe the alarm notification away (Android 14+ allows it). | The notification comes back at once, still with **Stop**. The sound continues until stopped. (§4.4) | |
| 1.9 | Both | Let it ring and touch nothing for 10 minutes. | Android: it stops by itself after 10 minutes. iPhone: with the app open, it stops after 10 minutes; with the app closed, AlarmKit's own behaviour applies (write down what happens). (§4.5) | |
| 1.10 | Android | Set the alarm's sound to one that doesn't exist (only possible with a legacy alarm), or check logcat for "Could not play an alarm sound" during any ring. | It never rings silently: it falls back to the default sound, then to the phone's alarm tone. | |

## 2. Snooze (contract §3, Q2)

| # | Phone | Steps | Expected | Result |
|---|---|---|---|---|
| 2.1 | Both | Let it ring. Press **Snooze** (notification on Android, system button on iPhone). | Silent now. It rings again 9 minutes later. | |
| 2.2 | Both | Snooze 3 times. | After the third snooze, the next ring has no **Snooze** button (Android) or snooze is refused (iPhone in-app). **Stop** still works. | |
| 2.3 | Android | Snooze with the app swiped away. | The re-ring comes on time. | |

## 3. One ring at a time (contract §3, Q7)

| # | Phone | Steps | Expected | Result |
|---|---|---|---|---|
| 3.1 | Android | Create two alarms for the same minute. Let them ring. Stop the first. | The second rings right after the first is stopped (within 10 minutes of its time). | |
| 3.2 | Android | Same, but wait 11 minutes before stopping the first. | Only the first rings. The second is missed, and its next day is still planned. | |

## 4. Reboot and app update (contract §6)

| # | Phone | Steps | Expected | Result |
|---|---|---|---|---|
| 4.1 | Both | Set an alarm for 5 minutes from now. Restart the phone and unlock it. | It still rings on time. | |
| 4.2 | Android | Set an alarm for 5 minutes from now. Restart the phone and **do not unlock it**. | It rings before the first unlock, with the verse (or the default text) in the notification. **Stop** works from the lock screen. If it does not ring, write down whether it rang right after unlocking. (direct boot, §5) | |
| 4.3 | Android | Set an alarm for 2 minutes from now. Turn the phone off before it rings. Turn it on 5 minutes after the alarm time. | It rings right after boot (late, within the 10-minute grace). | |
| 4.4 | Android | Same, but turn it on 15 minutes after the alarm time. | It does not ring (missed). The next occurrence is still planned. | |
| 4.5 | Android | Install a newer dev build over this one (A0's next build). Don't open the app. | Existing alarms still ring. | |
| 4.6 | Android | Only where a pre-engine build with the **same signing key** is on the phone (not the founder's phone: its first PC build needs an uninstall). Install this build over it, with alarms created on the old build. | They still ring without opening the app (the old store is migrated on update). Otherwise mark – . | |

## 5. Clock, time zone and DST (contract §6)

| # | Phone | Steps | Expected | Result |
|---|---|---|---|---|
| 5.1 | Both | Set a daily alarm for 06:30. Change the phone's time zone by hand (Settings → Date & time, automatic off), e.g. to London. Check the next alarm in the system clock/status bar. | It now rings at 06:30 London time. | |
| 5.2 | Both | Set the clock forward past an alarm by 30 minutes. | That alarm is missed (no ring). The next one is planned. | |
| 5.3 | Both | Set the clock forward to 5 minutes after an alarm. | It rings at once (late, within grace). | |
| 5.4 | Both | DST: set the time zone to New York and the date to Sat 13 Mar 2027, with a Sunday alarm at 02:30. | It rings at 03:30 on Sunday 14 Mar (the 02:30 that doesn't exist moves forward). | |
| 5.5 | Both | DST: New York, Sat 6 Nov 2027, Sunday alarm at 01:30. | It rings once on Sunday 7 Nov, at the first 01:30. | |
| 5.6 | Both | Put date and time back on automatic. | Alarms follow the real time again. | |

## 6. Offline cold start and the cache (contract §5, §7)

| # | Phone | Steps | Expected | Result |
|---|---|---|---|---|
| 6.1 | Both | Sign in, create an alarm, then turn on airplane mode and swipe the app away. Let it ring, and open the app from the alarm. | The ringing screen shows and stops the alarm. (This is the known failure `alarmStopPath.test.mjs` tracks.) | |
| 6.2 | Android | Same as 6.1, then press **Stop** in the notification instead of opening the app. | Stops. | |

## 7. Permissions (contract §3)

| # | Phone | Steps | Expected | Result |
|---|---|---|---|---|
| 7.1 | Android | Turn off "Alarms & reminders" for the app, then try to save an alarm. | Saving explains the alarm can't be scheduled; nothing silently fails. | |
| 7.2 | Android | Turn off notifications for the app, then try to save an alarm. | Same. | |
| 7.3 | iPhone | Settings → Bible Wake → turn off Alarms. Save an alarm. | Saving explains the permission is needed. | |
| 7.4 | Android 14+ | Turn off "full-screen notifications" for the app. Let it ring locked. | It still rings, as a heads-up notification with **Stop**. | |

## 8. Sign-out and cancel (contract §3, Q5)

| # | Phone | Steps | Expected | Result |
|---|---|---|---|---|
| 8.1 | Both | Delete an alarm while it rings (from the app). | Ringing stops. It never rings again. | |
| 8.2 | Both | Sign out while an alarm is set. | (After the G2 Alarms tab lands.) Pending alarms are removed and anything ringing stops. | |

## 9. Needs the G2 screens (run once A5's ringing screen and Alarms tab land)

| # | Phone | Steps | Expected | Result |
|---|---|---|---|---|
| 9.1 | Both | Settings → Test alarm. | Rings within a few seconds (iPhone: ~5 s, AlarmKit has no "ring now"). Stops the same ways. It doesn't count for rewards. A test never interrupts a real ringing alarm. | |
| 9.2 | Both | In-app snooze on the ringing screen. | Same as 2.1, with the same occurrence. | |
| 9.3 | iPhone 18 or older (if one is around) | Open the Alarms tab. | It explains that alarms need iOS 26 (`alarm.engineUnavailable`). Nothing is scheduled. (D-016) | |

## Notes for whoever runs this

- **What every ring should show:** the ringing screen or notification gets the occurrence from
  native state, not from the app's alarm list. A missing verse never blocks stopping.
- **If a row fails:** note the phone, OS version, build id and the exact time. On Android, save
  `adb logcat -d -s BibleWakeAlarm > alarm-log.txt`.
