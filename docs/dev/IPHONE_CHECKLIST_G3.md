# iPhone device checklist (first G3 pass)

- **Build:** EAS development build from main `76b0fd8` (iOS AlarmKit #41, Rive runtime #39, the companion #55).
- **Link:** https://expo.dev/accounts/tinochiwara/projects/mobile/builds/701f894b-7f9a-4d72-8765-468e184f726e
- **Phone:** iOS 26 or later, with Developer Mode on.

## Setup

1. Install the build from the link, in Safari on the iPhone.
2. On the PC, in `artifacts\mobile`, run `npx --yes pnpm@10 start`. The banner must say **Supabase: NEW**.
3. Open Bible Wake, then allow Alarms and the microphone.

In the steps below, "ring" means an alarm set 2 minutes ahead in the Alarms tab.

Write ✅ or ❌ on each line. For a ❌, say what happened.

## Alarm

The full rows are in `ALARM_DEVICE_CHECKLIST.md`; the row numbers are in brackets.

| # | Check | Result |
|---|---|---|
| 1 | Lock the phone, with silent mode and a Focus on. The alarm rings on time on the system alarm screen. (1.1) | |
| 2 | Swipe the app away and let it ring. The system Stop button stops it. (1.4) | |
| 3 | Open the app while it rings and slide to stop. The ringing screen is on top, and the sound stops before any unlock or recital. (1.5) | |
| 4 | With Airplane mode on and signed out, it rings, and both the in-app stop and the system Stop work. (1.6, 6.1) | |
| 5 | With the microphone denied, it rings and stops. (1.7) | |
| 6 | Snooze: it rings again 9 minutes later. After 3 snoozes, Stop still works. (2.1, 2.2) | |
| 7 | Touch nothing for 10 minutes. With the app open it stops itself. With the app closed, write down what happens. (1.9) | |
| 8 | Restart the phone before an alarm. It still rings. (4.1) | |
| 9 | Set the time zone to London by hand. A 06:30 daily alarm now rings at 06:30 London time. Put the time back on automatic afterwards. (5.1, 5.6) | |
| 10 | Settings → Bible Wake → Alarms off, then save an alarm. The app explains the missing permission. (7.3) | |
| 11 | Delete an alarm while it's ringing. It stops and never rings again. (8.1) | |

## Wake-up check fallback (QA-01, D-027)

| # | Check | Result |
|---|---|---|
| 15 | An alarm with a photo check, phone offline: slide. The photo can't verify, and a math problem appears. | |
| 16 | Camera denied in Settings: slide. Math appears straight away. | |
| 17 | Get the math wrong 3 times. **Stop alarm** appears; tap it: silence, "Good morning", Home. | |
| 18 | Wait 2 minutes on a check. **Stop alarm** appears. | |

## Dove

| # | Check | Result |
|---|---|---|
| 12 | `/dev/rive`: the dove plays, breathing at idle. Each activity chip changes its pose, each trigger plays its reaction, and Reduce Motion gives still poses. It stays smooth for a few minutes, with no heat or battery surprise. | |
| 13 | `/dev/companion`: take-off leaves to the upper right without being cut off. "Meet your dove" finishes within 4 seconds. | |

## Home

| # | Check | Result |
|---|---|---|
| 14 | Signed in, finish a lesson, then go back to Home. "Today's Scripture" shows Memorize filled. Pillars you didn't choose aren't shown. Signed out, there's no goals row and no streak pill. | |

If a line fails, iPhone logs can be read later through Xcode.
