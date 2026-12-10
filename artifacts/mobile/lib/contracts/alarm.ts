// Native alarm interface contract: machine-readable part.
// Human-readable contract: docs/contracts/native-alarm.md (read that first).
// Ticket: BW-G1-05. Owner: A3 Native alarm.
//
// Plain types and constants only, no runtime dependencies (G1 convention).
// No user-facing English here: anything shown to people is a string key (D-009).

import type {
  AlarmId,
  AlarmOccurrenceId,
  AlarmOccurrenceKind,
  BibleEditionId,
  ContentVersionRef,
  LocaleId,
  PassagePath,
  PassageRef,
  ScheduledForUtc,
  UserId,
} from "./ids";

export type { AlarmId, AlarmOccurrenceId, AlarmOccurrenceKind, ScheduledForUtc };

export const NATIVE_ALARM_CONTRACT_VERSION = "1.0.1";
export const NATIVE_ALARM_CONTRACT_STATUS = "draft" as "draft" | "frozen";

// ── Identifiers ─────────────────────────────────────────────────────────────

// AlarmId, AlarmOccurrenceId and ScheduledForUtc come from the IDs contract
// (docs/contracts/ids.md). A scheduled occurrence id is
// uuidv5(ALARM_OCCURRENCE_NAMESPACE, lower(alarmId) + "|" + scheduledForUtc)
// with scheduledForUtc at minute precision ("2026-12-08T11:30:00Z"); a test
// ring gets a UUIDv4. Snoozes keep the occurrence id.

/** Short alias used throughout this contract. */
export type OccurrenceId = AlarmOccurrenceId;

/** ISO 8601 UTC instant for event times, e.g. "2026-12-08T11:30:12.345Z". */
export type UtcInstant = string;
/** Local calendar date "YYYY-MM-DD". */
export type LocalDate = string;
/** Local wall-clock time "HH:MM", 24-hour. */
export type LocalTime = string;
/** IANA time zone, e.g. "America/Chicago". */
export type TimeZoneId = string;
/** 1 = Monday … 7 = Sunday (ISO 8601). Native layers convert at the edge. */
export type IsoWeekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;

// ── Alarm definition ────────────────────────────────────────────────────────

export type AlarmSchedule =
  | { kind: "once"; localDate: LocalDate; localTime: LocalTime }
  | { kind: "weekly"; weekdays: readonly IsoWeekday[]; localTime: LocalTime };

/**
 * "device": wall-clock alarm that follows the device's current time zone,
 * like the system clock app. The only policy in v1 (provisional).
 */
export type TimeZonePolicy = "device";

/** Verse snapshot cached on the device so a cold start needs no network. */
export interface AlarmPassageSnapshot {
  /** Passage path from the IDs contract, e.g. "rooted-in-the-word/unit-01/jhn-3-16". */
  passagePath: PassagePath;
  /** Bible edition id. Launch edition: "engwebp" (D-008). */
  editionId: BibleEditionId;
  contentVersion: ContentVersionRef;
  /** Language-neutral reference; the UI formats it per locale. */
  reference: PassageRef;
  /** Verse text copied verbatim from the seeded database. Never generated. */
  text: string;
  locale: LocaleId;
}

export interface AlarmSnoozePolicy {
  allowed: boolean;
  minutes: number;
  maxCount: number;
}

export interface AlarmSpec {
  alarmId: AlarmId;
  schedule: AlarmSchedule;
  timeZonePolicy: TimeZonePolicy;
  enabled: boolean;
  /** Bundled sound id (constants/alarmSounds). Unknown ids fall back to DEFAULT_SOUND_ID. */
  soundId: string;
  vibrate: boolean;
  snooze: AlarmSnoozePolicy;
  /** Null is allowed: the alarm still rings and stops; only the recital is skipped. */
  passage: AlarmPassageSnapshot | null;
  /** Opaque challenge config key owned by the recital contract (A2). */
  challengeKey: string | null;
  /** User that owns the alarm, or null for a guest. Used only for sign-out cleanup. */
  ownerUserId: UserId | null;
}

// ── Occurrences and ringing ─────────────────────────────────────────────────

export type OccurrenceState =
  | "pending"
  | "ringing"
  | "snoozed"
  | "stopped"
  | "cancelled"
  | "missed";

export const TERMINAL_OCCURRENCE_STATES: readonly OccurrenceState[] = [
  "stopped",
  "cancelled",
  "missed",
];

export interface ScheduledOccurrence {
  occurrenceId: OccurrenceId;
  alarmId: AlarmId;
  scheduledForUtc: ScheduledForUtc;
  /** Wall-clock time and zone the instant was computed from. */
  scheduledLocal: { date: LocalDate; time: LocalTime; timeZone: TimeZoneId };
  state: OccurrenceState;
  snoozeCount: number;
  /** When a snoozed occurrence rings again; null otherwise. */
  reringAtUtc: UtcInstant | null;
  /** "scheduled" (UUIDv5 id) or "test" (UUIDv4 id, never rewarded). */
  kind: AlarmOccurrenceKind;
}

export type RingSource =
  | "android-alarm-service"
  | "ios-alarmkit"
  | "ios-local-notification";

/**
 * What is ringing right now, read from NATIVE state. The ringing screen
 * renders from this, never from the JS alarms list or the network.
 */
export interface RingingState {
  occurrenceId: OccurrenceId;
  /** Null if native lost the definition; ringing and stop still work. */
  alarmId: AlarmId | null;
  startedAtUtc: UtcInstant;
  snoozeCount: number;
  source: RingSource;
  /** Offline cache entry for the alarm, or null if missing or unreadable. */
  cached: AlarmOfflineCacheEntry | null;
  kind: AlarmOccurrenceKind;
}

// ── Offline cache ───────────────────────────────────────────────────────────

export const OFFLINE_CACHE_SCHEMA_VERSION = 1;

/**
 * Stored natively on every successful schedule():
 * Android in device-protected storage (readable before first unlock after a
 * reboot); iOS in the App Group container shared with AlarmKit.
 * Holds no voice data and no personal content beyond the alarm itself.
 */
export interface AlarmOfflineCacheEntry {
  schemaVersion: typeof OFFLINE_CACHE_SCHEMA_VERSION;
  spec: AlarmSpec;
  writtenAtUtc: UtcInstant;
}

// ── Stop, snooze, schedule ──────────────────────────────────────────────────

export type StopReason =
  | "slide"
  | "recital-complete"
  | "native-ui"
  | "notification-action"
  | "timeout"
  | "alarm-cancelled"
  | "signed-out";

export interface StopRequest {
  /** Optional. A missing or stale id still silences whatever is ringing. */
  occurrenceId?: OccurrenceId;
  reason: StopReason;
}

export interface StopResult {
  /** True if something was ringing when stop() was called. */
  wasRinging: boolean;
  /** The occurrence that was silenced, if any. */
  occurrenceId: OccurrenceId | null;
}

/**
 * Things stop() must never need. Each one is a known way an alarm got
 * trapped: missing network, auth, entitlement, onboarding, mic, alarm record
 * (offline cold start), unlock, or a working JS runtime.
 */
export const STOP_MUST_NOT_DEPEND_ON = [
  "network",
  "auth-session",
  "entitlement",
  "onboarding-complete",
  "microphone-permission",
  "alarm-record",
  "offline-cache",
  "device-unlock",
  "js-runtime",
] as const;
export type StopIndependence = (typeof STOP_MUST_NOT_DEPEND_ON)[number];

export interface SnoozeRequest {
  occurrenceId?: OccurrenceId;
}

export type SnoozeResult =
  | { snoozed: true; occurrenceId: OccurrenceId; reringAtUtc: UtcInstant; snoozeCount: number }
  | { snoozed: false; reason: "nothing-ringing" | "not-allowed" | "limit-reached" | "unsupported" };

export type ScheduleRejection =
  | "permission-denied"
  | "exact-alarm-unavailable"
  | "engine-unavailable"
  | "invalid-spec";

export type ScheduleResult =
  | { status: "scheduled"; occurrences: readonly ScheduledOccurrence[] }
  | { status: "disabled" }
  | { status: "rejected"; reason: ScheduleRejection };

export type ReconcileTrigger =
  | "boot"
  | "locked-boot"
  | "time-set"
  | "timezone-changed"
  | "app-updated"
  | "app-start"
  | "app-foreground";

export interface ReconcileSummary {
  trigger: ReconcileTrigger;
  rescheduled: number;
  missed: number;
  /** Occurrences rung late because the trigger came within MISSED_RING_GRACE_MINUTES. */
  rungLate: number;
}

// ── Platform capabilities and permissions ──────────────────────────────────

export type AlarmEngine =
  | "android-alarm-manager"
  | "ios-alarmkit"
  | "ios-local-notification"
  | "unavailable";

export interface AlarmCapabilities {
  platform: "android" | "ios";
  osVersion: string;
  engine: AlarmEngine;
  ringsInSilentMode: boolean;
  ringsThroughFocus: boolean;
  loopsUntilStopped: boolean;
  /** A stop control that works without the app's JS (AlarmKit UI, notification action). */
  nativeStopControl: boolean;
  snooze: boolean;
  /** Longest single ring the engine allows, or null for "until stopped or MAX_RING_SECONDS". */
  maxRingSeconds: number | null;
}

export type PermissionState =
  | "granted"
  | "denied"
  | "not-determined"
  | "restricted"
  | "not-applicable";

export type AlarmPermissionKind =
  | "schedule-alarms"
  | "notifications"
  | "full-screen-intent"
  | "ignore-battery-optimizations";

export interface AlarmPermissionStatus {
  engine: AlarmEngine;
  /** iOS: AlarmKit authorization. Android: exact alarms (USE_EXACT_ALARM / SCHEDULE_EXACT_ALARM). */
  scheduleAlarms: PermissionState;
  notifications: PermissionState;
  /** Android 14+ full-screen intent. iOS: not-applicable. */
  fullScreenIntent: PermissionState;
  /** Android only; informational. */
  ignoreBatteryOptimizations: PermissionState;
  /** Informational for the recital. Never an input to ringing or stopping. */
  microphone: PermissionState;
  /** True when an enabled alarm will actually ring at its time. */
  canRing: boolean;
}

// ── Events (native → JS) ────────────────────────────────────────────────────

export type NativeAlarmEvent =
  | { type: "ringing"; ringing: RingingState }
  | { type: "stopped"; occurrenceId: OccurrenceId; reason: StopReason; atUtc: UtcInstant }
  | { type: "snoozed"; occurrenceId: OccurrenceId; reringAtUtc: UtcInstant; snoozeCount: number }
  | { type: "missed"; occurrenceId: OccurrenceId; scheduledForUtc: ScheduledForUtc }
  | { type: "reconciled"; summary: ReconcileSummary };

export interface Subscription {
  remove(): void;
}

// ── The interface ───────────────────────────────────────────────────────────

/**
 * One API for both platforms. Implemented natively in G2 (Android Kotlin in
 * plugins/withBootReceiver.js; iOS on expo-alarm-kit / AlarmKit). Behaviour
 * per platform is in docs/contracts/native-alarm.md. Expected failures are
 * results, not exceptions; stop() never rejects.
 */
export interface NativeAlarmModule {
  getCapabilities(): Promise<AlarmCapabilities>;
  getPermissionStatus(): Promise<AlarmPermissionStatus>;
  requestPermission(kind: AlarmPermissionKind): Promise<PermissionState>;
  /** Upsert: replaces every pending occurrence of spec.alarmId and rewrites its cache entry. */
  schedule(spec: AlarmSpec): Promise<ScheduleResult>;
  /** Cancels pending occurrences and the cache entry; silences it if it is ringing. */
  cancel(alarmId: AlarmId): Promise<void>;
  /** Cancels everything (sign-out). Silences anything ringing first. */
  cancelAll(reason: "signed-out" | "reset"): Promise<void>;
  /** Pending, ringing and snoozed occurrences, from native state only. */
  list(): Promise<readonly ScheduledOccurrence[]>;
  getRinging(): Promise<RingingState | null>;
  snooze(request: SnoozeRequest): Promise<SnoozeResult>;
  stop(request: StopRequest): Promise<StopResult>;
  reconcile(trigger: ReconcileTrigger): Promise<ReconcileSummary>;
  /**
   * Rings the alarm now as a test ("Test alarm" in settings): a "test"
   * occurrence with a UUIDv4 id, same ringing and stop rules, never rewarded.
   * Leaves the alarm's scheduled occurrences alone.
   */
  ringTest(spec: AlarmSpec): Promise<RingingState>;
  addListener(listener: (event: NativeAlarmEvent) => void): Subscription;
}

// ── Constants (provisional values, see the open questions) ─────────────────

export const DEFAULT_SNOOZE_MINUTES = 9;
export const DEFAULT_SNOOZE_MAX_COUNT = 3;
/** Ringing stops by itself after this long, as `stopped` with reason "timeout". */
export const MAX_RING_SECONDS = 10 * 60;
/** After boot or a clock change, an occurrence this late still rings; older ones are `missed`. */
export const MISSED_RING_GRACE_MINUTES = 10;
export const DEFAULT_SOUND_ID = "bright_chirps";

/**
 * Deep link native uses to open the ringing screen:
 * biblewake://alarm/ringing?alarmId=…&occurrenceId=…&scheduledForUtc=…&kind=…
 * It is what buildDeepLink("alarm.ringing", …) produces in the navigation
 * contract (BW-G1-03), which owns the route. Per ids.md the payload carries the
 * occurrence id plus alarmId and scheduledForUtc, so the screen works before
 * any database read; the screen still renders from getRinging().
 */
export const RINGING_DEEP_LINK = {
  scheme: "biblewake",
  route: "alarm/ringing",
  params: ["alarmId", "occurrenceId", "scheduledForUtc", "kind"],
} as const;

/** Screens that may never replace or cover the ringing screen. */
export const RINGING_SCREEN_OUTRANKS = [
  "onboarding",
  "paywall",
  "auth",
  "access-loading",
] as const;
