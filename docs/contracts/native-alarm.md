# Native alarm interface

| | |
|---|---|
| Version | 1.0.2 |
| Status | draft |
| Owner | A3 Native alarm |
| Ticket | BW-G1-05 ([backlog/G1.md](../product/backlog/G1.md)) |
| Types | [`artifacts/mobile/lib/contracts/alarm.ts`](../../artifacts/mobile/lib/contracts/alarm.ts) |
| Fake and tests | [`alarm.fake.mjs`](../../artifacts/mobile/lib/contracts/alarm.fake.mjs), [`alarm.test.mjs`](../../artifacts/mobile/lib/contracts/alarm.test.mjs) |

## 1. Purpose

This contract defines one API that the rebuilt app uses to schedule, ring, snooze and stop
alarms on Android and iOS. It also fixes the rules that keep a ringing alarm stoppable.

The rule it exists for (EXECUTION_PLAN §4.2, D-003): **a ringing alarm can always be
stopped, whether offline, logged out, on an expired subscription or with the microphone
denied. Paywalls and onboarding never sit in front of a ringing alarm.**

The two failures recorded as known failures in `lib/alarmStopPath.test.mjs` cannot happen
under this contract (§7).

## 2. Definitions

| Term | Meaning |
|---|---|
| **Alarm** | A definition the user creates: schedule, sound, verse, snooze policy. Id: `AlarmId` (UUID). |
| **Occurrence** | One ring of one alarm at one scheduled instant. Id: `OccurrenceId`. Snoozes keep the same occurrence id. |
| **Engine** | What makes the phone ring: `android-alarm-manager` (Kotlin from `plugins/withBootReceiver.js`), `ios-alarmkit` (`expo-alarm-kit`, iOS 26+), `ios-local-notification` (reserved; not built in Release 1, D-016) or `unavailable` (iOS below 26 in Release 1). |
| **Native state** | What the engine and its on-device store know, without JS, network or the account. |
| **Offline cache** | The per-alarm `AlarmOfflineCacheEntry` written natively on every schedule (§5). |
| **Ringing screen** | The app screen shown for a ringing occurrence (route owned by the navigation contract, BW-G1-03). |
| **Terminal outcome** | `stopped`, `cancelled` or `missed`. Each occurrence gets exactly one. |

### Occurrence ids

Occurrence ids follow the [IDs contract](ids.md) (`AlarmOccurrenceId`, `ScheduledForUtc`,
`ALARM_OCCURRENCE_NAMESPACE`, `ALARM_OCCURRENCE_TEST_VECTORS` in `ids.ts`):

- A **scheduled** occurrence is
  `uuidv5(ALARM_OCCURRENCE_NAMESPACE, lower(alarmId) + "|" + scheduledForUtc)`, where
  `scheduledForUtc` is the planned fire time in UTC at minute precision
  (`2026-12-08T11:30:00Z`). Its `kind` is `"scheduled"`.
- A **test ring** (`ringTest`, the "Test alarm" in settings) is a UUIDv4 with `kind: "test"`.
  It is never rewarded.
- Scheduled ids are **deterministic**:
  - the device creates them offline;
  - Android native, iOS and JS derive the same id independently;
  - a reboot reschedule reproduces them;
  - the server counts each occurrence once (rule 6) and can verify an id by recomputing it.
- A snooze keeps the occurrence id.
- When an occurrence moves to a new instant before it rings (time-zone or clock change), it
  gets a new id. The old one never rang, so nothing was counted for it.
- The native layer decides the real fire time under DST (§6), and that instant is the
  `scheduledForUtc`, as `ids.md` requires.

**Deriving the id natively is practical on both platforms** (answers `ids.md` open question 2:
yes to deterministic UUIDv5). The work is SHA-1 over the 16 namespace bytes plus the UTF-8
name, then setting the version and variant bits. That's about 15 lines per platform, with
no new dependency:

| Where | SHA-1 | Note |
|---|---|---|
| Android (Kotlin, `AlarmScheduler` / `BootReceiver`) | `java.security.MessageDigest.getInstance("SHA-1")`, available on every API level | `java.util.UUID.nameUUIDFromBytes` is MD5 (v3), so don't use it; set the bits by hand |
| iOS (Swift, alongside `expo-alarm-kit`) | `CryptoKit.Insecure.SHA1` (iOS 13+) | `CommonCrypto` `CC_SHA1` also works |
| JS (app) | `expo-crypto` `digest(SHA1)`, or a small pure-JS SHA-1 so ids stay synchronous | the fake uses `node:crypto` for tests |
| Server | `uuid_generate_v5` (`uuid-ossp`), already in `ids.md` | |

Each implementation runs `ALARM_OCCURRENCE_TEST_VECTORS` from `ids.ts` as a unit test (a G2
acceptance item). The fake already does (`alarm.test.mjs`). The id is computed when an
occurrence is planned or delivered, never on the stop path. So a hashing failure can't block
`stop()`: the ring would carry no id, and `stop()` doesn't need one (§4.2).

## 3. Interface

The full types are in `alarm.ts`. Summary:

```ts
interface NativeAlarmModule {
  getCapabilities(): Promise<AlarmCapabilities>;
  getPermissionStatus(): Promise<AlarmPermissionStatus>;
  requestPermission(kind: AlarmPermissionKind): Promise<PermissionState>;
  schedule(spec: AlarmSpec): Promise<ScheduleResult>;      // upsert per alarmId
  cancel(alarmId: AlarmId): Promise<void>;                 // silences it if ringing
  cancelAll(reason: "signed-out" | "reset"): Promise<void>;
  list(): Promise<readonly ScheduledOccurrence[]>;          // native state only
  getRinging(): Promise<RingingState | null>;               // native state only
  snooze(request: SnoozeRequest): Promise<SnoozeResult>;
  stop(request: StopRequest): Promise<StopResult>;          // never rejects
  reconcile(trigger: ReconcileTrigger): Promise<ReconcileSummary>;
  ringTest(spec: AlarmSpec): Promise<RingingState>;          // UUIDv4 "test" occurrence
  addListener(listener: (event: NativeAlarmEvent) => void): Subscription;
}
```

Expected failures are **results, not exceptions**: `schedule` returns `rejected` with a
reason, and `snooze` returns `snoozed: false` with a reason. `stop` never rejects.

### Occurrence lifecycle

```
pending ──ring──▶ ringing ──snooze──▶ snoozed ──re-ring──▶ ringing
   │                 │
   │                 └──stop / timeout / cancel──▶ stopped   (terminal)
   ├──cancel / reschedule before it rings──────▶ cancelled  (terminal; or dropped, see §6)
   └──device off or clock jump past the grace──▶ missed     (terminal)
```

- One ring at a time. An occurrence that comes due while another one rings waits. It rings
  once the first is silenced if it is still within `MISSED_RING_GRACE_MINUTES`; otherwise it
  is `missed`.
- When a weekly occurrence reaches a terminal state, the next one for that weekday is
  planned.

### Method behaviour per platform

"Android" means the Kotlin engine generated by `plugins/withBootReceiver.js`. "iOS 26+" means
AlarmKit through the patched `expo-alarm-kit`. "iOS < 26" describes the `ios-local-notification`
fallback, which is **not built in Release 1** (D-016). Below iOS 26:
- `getCapabilities` reports engine `unavailable`.
- `schedule` returns `rejected` / `engine-unavailable`.
- The Alarms tab explains, through a string key, that alarms need iOS 26.

The column is kept for a possible later release.

| Method | Android | iOS 26+ | iOS < 26 |
|---|---|---|---|
| `getCapabilities` | engine `android-alarm-manager`; rings in silent mode and Focus; loops until stopped; native stop control = notification action; snooze yes | engine `ios-alarmkit`; rings in silent mode and Focus; loops until stopped; native stop control = AlarmKit system UI; snooze yes | engine `ios-local-notification`; doesn't ring in silent mode or Focus; one sound of at most 30 s (`maxRingSeconds: 30`); native stop control = dismissing the notification; snooze no |
| `getPermissionStatus` | `scheduleAlarms` = exact-alarm capability (`USE_EXACT_ALARM` / `canScheduleExactAlarms`); `notifications`; `fullScreenIntent` (Android 14+); `ignoreBatteryOptimizations` (informational) | `scheduleAlarms` = AlarmKit authorization; `fullScreenIntent` and battery = `not-applicable` | `scheduleAlarms` = notification authorization (time-sensitive) |
| `requestPermission` | opens the system prompt or settings screen; returns the state afterwards | AlarmKit `requestAuthorization()` (the system prompt shows once) | notification authorization |
| `schedule` | writes the cache entry, then `setExactAndAllowWhileIdle` for the next occurrence of each weekday; replaces earlier pending occurrences for the alarm | writes the cache entry to the App Group, then schedules an AlarmKit alarm (repeating for weekly) | writes the cache entry, then schedules time-sensitive local notifications for the next occurrences |
| `cancel` | cancels the pending intents and the cache entry; stops `AlarmService` if this alarm is ringing | cancels the AlarmKit alarm (which also ends alerting) and the cache entry | removes pending and delivered notifications and the cache entry |
| `cancelAll` | as `cancel`, for every alarm; silences first | as `cancel`, for every alarm | as `cancel`, for every alarm |
| `list` | from the native schedule store (never from JS or the network) | from the App Group store, cross-checked with AlarmKit's alarm list | from the store, cross-checked with pending notifications |
| `getRinging` | from `AlarmService` state | from AlarmKit's alerting state | from the delivered notification the user opened, if any |
| `snooze` | stops the sound now; an exact alarm re-rings after `minutes`; same occurrence id | AlarmKit snooze (countdown); same occurrence id | returns `unsupported` |
| `stop` | stops `AlarmService` (sound, vibration, foreground notification) whatever the occurrence; works from the notification action with JS dead | AlarmKit stop / cancel of the alerting alarm; the system UI stop works with the app not running | removes the delivered notification; the sound is already finished |
| `reconcile` | run by `BootReceiver` (`BOOT_COMPLETED`, `LOCKED_BOOT_COMPLETED`, `MY_PACKAGE_REPLACED`), by `TIME_SET` and `TIMEZONE_CHANGED`, and on app start | on app start and foreground: re-sync with AlarmKit (the system keeps alarms across reboot) | on app start and foreground |
| `ringTest` | starts `AlarmService` now with a `test` occurrence; same stop paths | an AlarmKit alarm a few seconds ahead (AlarmKit has no "ring now"), `test` occurrence | an immediate local notification, `test` occurrence |
| `addListener` | events from the module; `AlarmService` start opens the ringing deep link | events from AlarmKit updates and the launch payload | events from notification responses |

## 4. Stop: the safety rules

1. **`stop()` depends only on native ringing state.** It must not need any item in
   `STOP_MUST_NOT_DEPEND_ON`: network, auth session, entitlement, onboarding, microphone
   permission, the alarm record, the offline cache, a device unlock, or a working JS runtime.
2. **`stop()` never rejects and is idempotent.** With nothing ringing it resolves
   `{ wasRinging: false, occurrenceId: null }`. Its `occurrenceId` is optional. A missing or
   stale id still silences whatever is ringing, because the user is looking at a ringing
   alarm.
3. **After `stop()` resolves, `getRinging()` returns `null`.** Exactly one `stopped` event is
   emitted per occurrence.
4. **There is always a native stop control** that works with JS dead: AlarmKit's system UI on
   iOS 26+, and a Stop action on the Android alarm notification (G2 adds it; §10).
5. **Ringing always ends.** If nobody stops it, it stops itself after `MAX_RING_SECONDS`
   (provisional 10 min) as `stopped` with reason `timeout`, or after the engine's
   `maxRingSeconds`.
6. **Silencing never requires unlocking the phone.** Continuing to the recital may ask for
   an unlock. Cancelling the unlock leaves the alarm silenced, not ringing.
7. **The ringing screen outranks everything in `RINGING_SCREEN_OUTRANKS`** (onboarding,
   paywall, auth, the access-loading overlay). While `getRinging()` is non-null, the app must
   not replace or cover the ringing screen with any of them. The navigation contract
   (BW-G1-03) implements this; this contract defines the rule.
8. **The ringing screen renders from `RingingState`**, read from native, and the verse from
   `RingingState.cached`. It never renders from the JS alarms list or the network. With
   `cached = null` it still shows the stop control and skips the recital.
9. **The microphone, entitlement and sign-in state never change whether an alarm rings.**
   `canRing` is computed from the engine and alarm/notification permissions only.

## 5. Offline cache

On every successful `schedule()`, native code writes an `AlarmOfflineCacheEntry`:

- `schemaVersion` (`OFFLINE_CACHE_SCHEMA_VERSION`, 1)
- the whole `AlarmSpec`: schedule, sound, vibration, snooze policy, `ownerUserId`
  and the verse snapshot (`AlarmPassageSnapshot`: passage path, edition `engwebp`, content version,
  structured reference, verbatim seeded text, locale)
- `writtenAtUtc`

Where it is stored:

- **Android:** device-protected storage, so an alarm can ring and show its verse before the
  first unlock after a reboot (direct boot). The schedule index is stored there too.
- **iOS:** the App Group container shared with AlarmKit.

Rules:

- The cache holds no voice data and no personal content beyond the alarm itself (rule 7).
  Verse text comes only from the seeded database (D-008).
- A cold start with no network can show the verse and stop the alarm from native state and
  the cache alone.
- A missing or unreadable cache entry never blocks ringing or stopping (§4.1, §4.8).
- `cancel` and `cancelAll` delete the matching entries.
- The JS app treats the cache as write-through, not as a source of truth for the account:
  account data still syncs through the backend contracts.

## 6. Time: reboot, DST and time-zone changes

- **Wall-clock alarms.** `timeZonePolicy: "device"`: an alarm set for 06:30 rings at 06:30
  in whatever zone the phone is in, like the system clock app. Occurrences store the instant
  (`scheduledForUtc`) and the wall time and zone it came from (`scheduledLocal`), in line
  with D-009 (UTC plus time zone).
- **Spring-forward gap.** A wall time that doesn't exist moves forward by the length of the
  gap: 02:30 becomes 03:30.
- **Fall-back overlap.** A wall time that happens twice rings once, at the earlier instant.
- **Time-zone change** (`TIMEZONE_CHANGED`, or a zone difference found on app start):
  pending occurrences that have not come due are recomputed for the new zone and get new
  ids. Dropped ids never rang and are not outcomes.
- **Manual clock change** (`TIME_SET`): handled the same way. Occurrences that are now in the
  past are handled as after a reboot.
- **Reboot and app update:** `reconcile("boot" | "locked-boot" | "app-updated")`.
  - Pending occurrences keep their ids.
  - An occurrence that came due while the phone was off rings late if it is within
    `MISSED_RING_GRACE_MINUTES` (provisional 10 min). Otherwise it becomes `missed` and the
    next one is planned.
  - On iOS 26+ AlarmKit keeps alarms across reboots itself; the app only re-syncs its store.
- **App start and foreground:** `reconcile("app-start" | "app-foreground")`, which is
  idempotent.

## 7. The two known failures are impossible under this contract

| Known failure (`lib/alarmStopPath.test.mjs`) | Why it can't happen here | Checked by |
|---|---|---|
| The paywall or onboarding redirect, or the gate overlay, replaces or covers `alarm-ringing` | §4.7: those screens are in `RINGING_SCREEN_OUTRANKS` and may not replace or cover the ringing screen while `getRinging()` is non-null | `alarm.test.mjs`: "every screen the current gate puts over alarm-ringing is one the contract forbids" |
| Offline cold start: `alarms` is empty, so slide-to-stop returns early while `AlarmService` keeps ringing | §4.1 and §4.8: `stop()` takes no alarm record, and the screen reads `RingingState` from native, not the JS list. `StopRequest.occurrenceId` is optional | `alarm.test.mjs`: "offline cold start: stop silences with no JS alarm list, cache or definition" (each profile) |

When G2 builds the ringing screen and gate on this contract, the `todo` markers in
`lib/alarmStopPath.test.mjs` are removed. If those tests then fail, the build does not
conform.

## 8. Events, analytics and settlement

- Native emits `ringing`, `stopped` (with `StopReason`), `snoozed`, `missed` and
  `reconciled`.
- The JS layer turns terminal outcomes into a local outbox keyed by `occurrenceId`. A1's
  settlement and event contracts (BW-G1-02) define the payloads. Because ids are
  deterministic and each occurrence has exactly one terminal outcome, a retry never counts
  twice.
- Test rings (`kind: "test"`) ring and stop the same way but never count toward rewards or stats. A test ring never interrupts a real alarm that is ringing.
- No user-facing text crosses this interface. Native strings use keys (D-009), for example
  `alarm.notification.title`, `alarm.notification.body`, `alarm.notification.action.stop`
  and `alarm.notification.action.snooze`. Android resolves them from localized resources;
  iOS from the string catalogue passed to AlarmKit.

## 9. Open questions (each has a provisional default)

| # | Question | Provisional default |
|---|---|---|
| Q1 | What happens below iOS 26, where AlarmKit doesn't exist? Today nothing is scheduled at all, silently. | **Decided (D-016, founder, 2026-12-08): alarms are iOS 26+ only.** Engine `unavailable` below iOS 26; the Alarms tab explains why (string key) instead of failing silently. No local-notification fallback in Release 1. |
| Q2 | Snooze length and limit | 9 minutes, at most 3 snoozes, on by default and adjustable per alarm. |
| Q3 | Auto-stop after ringing with nobody stopping it | 10 minutes (`MAX_RING_SECONDS`), recorded as `stopped` / `timeout`. Whether a timeout counts as a missed wake-up is A1's call. |
| Q4 | Late-ring grace after a reboot or clock change | 10 minutes (`MISSED_RING_GRACE_MINUTES`). |
| Q5 | Sign-out | `cancelAll("signed-out")`: anything ringing is silenced and pending alarms and the cache are cleared. An expired session (not an explicit sign-out) changes nothing. |
| Q6 | Must silencing wait for a device unlock on Android? | No (§4.6). The unlock is asked for before the recital, not before silencing. |
| Q7 | Two alarms due at once | One rings; the other rings after it is silenced, within the grace window (§3). |

## 10. Status after G2 (built; verified on devices in G3)

G1 listed the gaps between the app of the time and this contract. G2 closed them; the device
checks are in [`docs/dev/ALARM_DEVICE_CHECKLIST.md`](../dev/ALARM_DEVICE_CHECKLIST.md).

| Gap (G1) | Built in | Where |
|---|---|---|
| Android: no Stop or Snooze on the notification; never timed out | #38 | `plugins/kotlin/alarm/AlarmService.kt`, `AlarmReceivers.kt`; `MAX_RING_SECONDS` in `AlarmEngine.kt` |
| Android: only `BOOT_COMPLETED`; credential-protected store | #38 | `BootReceiver` handles boot, locked boot, update, `TIME_SET`, `TIMEZONE_CHANGED`; `AlarmStore.kt` is device-protected; reconcile also runs on app start |
| Android: one-time alarms dropped on restore; duplicate rows; `hashCode()` request codes | #38 | `AlarmEngine.reconcile`; rows keyed by occurrence id; a persisted request-code counter |
| Android: no `list`, `getRinging`, `snooze` | #38 | `BibleWakePackage.kt` + `features/alarm/androidBridge.ts` |
| Android: deep link without `occurrenceId`; English notification text | #38 | `RINGING_DEEP_LINK` (1.0.1); strings from `locales/` |
| iOS: no alerting, stop or snooze state | #41 | `patches/expo-alarm-kit@0.1.11.patch`; `features/alarm/iosBridge.ts` |
| iOS: launch payload has only the alarm id | #41 | the occurrence is derived from the cached schedule (`slotForRing`); the intents record stop and snooze taps |
| iOS below 26: nothing scheduled, silently | #35 | engine `unavailable`; `alarm.engineUnavailable` for the Alarms tab (D-016) |
| JS: the ringing screen depended on the JS alarm list | #44, #82 | `app/alarm/ringing.tsx` renders from `getRinging()`; Stop needs only native state |

Known limits, by design or for later:
- **iOS `MAX_RING_SECONDS`** is applied by the app only while it runs. With the app closed,
  AlarmKit decides how long it rings.
- **Android before the first unlock:** the alarm rings and the notification's Stop works, and
  the verse is in the notification, but the app screen can't open (React Native isn't direct-boot
  aware).
- **The App Group id** is still passed from JS (`group.com.tinochiwara.biblewake`). The patch
  remembers it across launches, so the intents work in a cold process.
- **`maxRingSeconds` in `getCapabilities()`** is the engine's own single-ring limit. It is `null`
  on Android and iOS 26+: they ring until stopped, and `MAX_RING_SECONDS` (600) ends the ring.
  The Android module's internal `contractInfo()` reports that 600 as its own `maxRingSeconds`
  field. It is a different value, not a disagreement.
- **The recital and checks** use the app's alarm record for the user's verse and wake-up checks.
  With no record (an offline cold start), the recital uses the offline cache's seeded passage and
  there are no checks (§4.8).

## 11. Out of scope

- The recital, scoring and challenge flow (A2), apart from the rule that silencing never
  waits for them.
- Settlement, streak and event payloads (A1, BW-G1-02).
- Route names, deep-link formats and the gate implementation (A5, BW-G1-03). This contract
  only sets the ranking rule in §4.7.
- Sound files, alarm UI and copy.
- Native code changes. Those are G2, with device tests in G3.

## Changelog

- 1.0.0 (draft, 2026-12-08): first version. Q1 decided the same day: iOS 26+ only (D-016).
- 1.0.1 (draft, 2026-12-09): `RINGING_DEEP_LINK` is the navigation contract's route,
  `biblewake://alarm/ringing?alarmId=…&occurrenceId=…&scheduledForUtc=…&kind=…` (what
  `buildDeepLink("alarm.ringing", …)` produces), instead of `alarm-ringing`. Native emits it
  from the first build that has the engine (BW-G2-02). Links from older builds are mapped in
  JS by the app shell.
- 1.0.2 (editorial, 2026-12-10): §10 is now the status after G2 (what was built, where, and the
  known limits), and `maxRingSeconds` is explained (QA-11e). No interface change, so
  `NATIVE_ALARM_CONTRACT_VERSION` and the engine's `contractVersion` stay `1.0.1`.
