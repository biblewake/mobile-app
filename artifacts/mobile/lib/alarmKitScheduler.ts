/**
 * alarmKitScheduler — iOS 26+ AlarmKit scheduling layer.
 *
 * Uses Apple's AlarmKit framework (via expo-alarm-kit) to schedule alarms that:
 *  - Break through silent mode and all Focus filters
 *  - Display a full-screen alert on the Lock Screen and Dynamic Island
 *  - Appear on Apple Watch
 *
 * This module is a no-op on Android / web. All Platform.OS checks are explicit
 * so AlarmKit code never executes on non-iOS platforms.
 */

import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";
import type { LaunchPayload, AuthorizationStatus } from "expo-alarm-kit";

import { Alarm } from "@/context/AlarmContext";

// Re-export LaunchPayload as AlarmKitPayload for backward compatibility.
export type AlarmKitPayload = LaunchPayload;
export type { AuthorizationStatus };

/** Possible outcomes of a scheduleAlarmKit call. */
export type AlarmKitScheduleResult = "ok" | "denied" | "unavailable" | "error";

export interface ScheduleAlarmKitOptions {
  /**
   * When true, skip the requestAuthorization() call and proceed directly to
   * scheduling. Use this for background reschedule paths so the iOS auth
   * dialog is never triggered outside an explicit user action.
   *
   * Default: false — authorization is requested (triggers system prompt on first call).
   */
  skipAuth?: boolean;
}

// ── Persisted authorization status ───────────────────────────────────────────
// We persist whether AlarmKit authorization is denied so useAlarmPermission can
// reflect the state without calling requestAuthorization() passively (which
// would trigger the system prompt when status is notDetermined).

const AK_AUTH_DENIED_KEY = "@bible_wake_ak_auth_denied";

/**
 * Read the persisted AlarmKit denied flag (set by scheduleAlarmKit).
 * Safe to call at any time — never triggers the iOS system prompt.
 * Returns false on Android / web / any read error.
 */
export async function getAlarmKitAuthDenied(): Promise<boolean> {
  if (Platform.OS !== "ios") return false;
  try {
    const val = await AsyncStorage.getItem(AK_AUTH_DENIED_KEY);
    return val === "true";
  } catch {
    return false;
  }
}

/**
 * Check the live AlarmKit authorization status and sync AsyncStorage when the
 * cached state says "denied".
 *
 * Safe to call on every app foreground — it only calls requestAuthorization()
 * when the cached flag is already "true" (denied), meaning the user has already
 * made a decision, so iOS will NOT re-show the system prompt.
 *
 * If the cached flag is not set (authorized or notDetermined), the function
 * returns false immediately without calling requestAuthorization(), preventing
 * an unwanted permission prompt during passive checks.
 *
 * Returns the up-to-date "denied" state (true = still denied, false = authorized).
 * Always returns false on Android / web.
 */
export async function syncAlarmKitAuthIfDenied(): Promise<boolean> {
  if (Platform.OS !== "ios") return false;

  // Only hit the live API when we already have a persisted "denied" flag.
  // If no flag exists, the user is authorized (or never asked) — skip the call
  // to avoid triggering the system prompt while status is notDetermined.
  const wasDenied = await getAlarmKitAuthDenied();
  if (!wasDenied) return false;

  const ak = getAk();
  if (!ak || !ensureConfigured()) {
    // AlarmKit unavailable — leave the cached flag as-is and report denied.
    return true;
  }

  let status: AuthorizationStatus;
  try {
    status = await ak.requestAuthorization();
  } catch {
    // Treat errors conservatively — keep "denied" state.
    return true;
  }

  if (status === "authorized") {
    try {
      await AsyncStorage.removeItem(AK_AUTH_DENIED_KEY);
    } catch {
      // best-effort
    }
    return false;
  }

  // Still denied or notDetermined — ensure the flag is written.
  try {
    await AsyncStorage.setItem(AK_AUTH_DENIED_KEY, "true");
  } catch {
    // best-effort
  }
  return true;
}

/**
 * Persist the AlarmKit authorization result so useAlarmPermission can reflect
 * the real state without triggering the system prompt on passive checks.
 *
 * Call this immediately after requestAlarmKitPermission() resolves:
 *   - "authorized"        → remove the key (permission granted)
 *   - "denied"            → write "true" (user explicitly denied)
 *   - "notDetermined"     → write "true" (asked but not yet answered)
 *   - "unavailable"       → no-op (AlarmKit not available on this build/device;
 *                           do NOT set the denied flag — the user was never asked)
 */
export async function persistAlarmKitAuthStatus(
  status: AuthorizationStatus | "unavailable"
): Promise<void> {
  if (Platform.OS !== "ios") return;
  if (status === "unavailable") return;
  try {
    if (status === "authorized") {
      await AsyncStorage.removeItem(AK_AUTH_DENIED_KEY);
    } else {
      await AsyncStorage.setItem(AK_AUTH_DENIED_KEY, "true");
    }
  } catch {
    // best-effort
  }
}

// ── Pending wake-up-check window tracking ───────────────────────────────────
// Tracks, per alarm ID, the epoch at which its scheduled "_wakeup" secondary
// alarm is due to fire. Used by rescheduleAllAlarms() (backgroundAlarmCheck.ts)
// to detect "we're currently in the 10-minute gap between this alarm's main
// ring and its pending wake-up check" and skip touching that alarm this cycle
// — recomputing/overwriting it here would push the pending follow-up to the
// next occurrence instead of leaving today's one alone.

const PENDING_WAKEUP_KEY = "@bible_wake_pending_wakeup_epochs_ios";

async function loadPendingWakeups(): Promise<Record<string, number>> {
  try {
    const raw = await AsyncStorage.getItem(PENDING_WAKEUP_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

async function savePendingWakeups(map: Record<string, number>): Promise<void> {
  try {
    await AsyncStorage.setItem(PENDING_WAKEUP_KEY, JSON.stringify(map));
  } catch {}
}

/** Remove any tracked pending wake-up window for this alarm (used on cancel). */
export async function clearPendingWakeUpWindow(alarmId: string): Promise<void> {
  const map = await loadPendingWakeups();
  if (map[alarmId] !== undefined) {
    delete map[alarmId];
    await savePendingWakeups(map);
  }
}

/**
 * True when `alarmId`'s main alarm has already fired today and its
 * secondary wake-up-check alarm (10 min later) is still pending.
 */
export async function isWithinPendingWakeUpWindow(alarmId: string): Promise<boolean> {
  const map = await loadPendingWakeups();
  const wakeupEpoch = map[alarmId];
  if (wakeupEpoch === undefined) return false;
  const nowEpoch = Math.floor(Date.now() / 1000);
  const mainEpoch = wakeupEpoch - 600;
  if (nowEpoch >= mainEpoch && nowEpoch < wakeupEpoch) return true;
  if (nowEpoch >= wakeupEpoch) {
    delete map[alarmId];
    await savePendingWakeups(map);
  }
  return false;
}

// ── Lazy require guard ────────────────────────────────────────────────────────
// expo-alarm-kit is iOS-only. Using require() keeps the module from being
// evaluated on Android/web and avoids a hard import that would fail on those
// platforms.

type ExpoAlarmKitModule = typeof import("expo-alarm-kit");

function getAk(): ExpoAlarmKitModule | null {
  if (Platform.OS !== "ios") return null;
  // expo-alarm-kit uses the JSI-based Expo Modules API (requireNativeModule),
  // which does NOT register itself in the legacy NativeModules bridge object.
  // Checking NativeModules.ExpoAlarmKit therefore always returns undefined and
  // causes the permission dialog to never appear. Rely solely on the try/catch
  // around require() to detect a missing module.
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    return require("expo-alarm-kit") as ExpoAlarmKitModule;
  } catch {
    return null;
  }
}

// ── configure() — synchronous, called once ───────────────────────────────────
// The real expo-alarm-kit API has configure() as a synchronous call that
// returns boolean. We call it lazily on first use and cache the result.
//
// IMPORTANT — One-time manual setup required for configure() to return true:
//   The App Group "group.com.tinochiwara.biblewake" must be registered in the
//   Apple Developer Portal (Identifiers → App Groups) and included in the app's
//   provisioning profile before configure() will succeed on device builds. EAS
//   must be re-run with credentials after adding the App Group so the profile is
//   regenerated. Without this, configure() returns false and alarms will not fire
//   even though the permission dialog appears. This is a one-time manual step.

let _configured = false;

function ensureConfigured(): boolean {
  if (_configured) return true;
  const ak = getAk();
  if (!ak) return false;
  try {
    const ok = ak.configure("group.com.tinochiwara.biblewake");
    if (!ok) {
      console.warn(
        "[AlarmKit] configure() returned false — App Group " +
        "'group.com.tinochiwara.biblewake' may not be registered in Apple " +
        "Developer Portal or included in the provisioning profile. " +
        "Alarm scheduling will fail, but permission requests will still proceed."
      );
    }
    _configured = ok;
    return ok;
  } catch {
    return false;
  }
}

// ── Helpers ───────────────────────────────────────────────────────────────────

/**
 * Derive the AlarmKit soundName from a Bible Wake sound ID.
 *
 * Sound IDs follow the pattern "<category>_<filename_stem>", e.g.:
 *   "bright_chirps"        → "chirps.mp3"
 *   "calm_morning_chirp"   → "morning_chirp.mp3"
 *   "energetic_pop_it_up"  → "pop_it_up.mp3"
 *
 * withAlarmSounds.js flattens all .mp3 files from assets/sounds/ into
 * the iOS app bundle root as native resources (no subdirectory). AlarmKit's
 * AlertSound.named() — like UNNotificationSound.named() — requires the
 * filename WITH extension (e.g. "chirps.mp3"), not just the stem.
 *
 * Returns undefined if soundId is falsy so that AlarmKit falls back to its
 * built-in default tone.
 */
function soundNameFromSoundId(soundId: string | undefined): string | undefined {
  if (!soundId) return undefined;
  const idx = soundId.indexOf("_");
  const stem = idx === -1 ? soundId : soundId.slice(idx + 1);
  return `${stem}.mp3`;
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Initialize AlarmKit (configure the App Group). Safe to call eagerly on iOS,
 * but scheduling calls also call ensureConfigured() implicitly.
 * No-op on Android / web.
 */
export async function initAlarmKit(): Promise<void> {
  ensureConfigured();
}

/**
 * Request Alarms permission explicitly.
 *
 * On iOS, shows the iOS system prompt on the first call; subsequent calls
 * return the cached status without prompting.
 *
 * Returns "authorized", "denied", "notDetermined", or "unavailable".
 * No-op on Android / web (returns "unavailable").
 *
 * NOTE: For spec-compliant behavior, prefer calling scheduleAlarmKit() on
 * first alarm save — it requests authorization automatically. Only call this
 * directly when you need the status without scheduling (e.g. permission checks).
 */
export async function requestAlarmKitPermission(): Promise<AuthorizationStatus | "unavailable"> {
  const ak = getAk();
  if (!ak) {
    console.log("[AlarmKit] Module not available — getAk() returned null");
    return "unavailable";
  }
  // configure() is only needed for scheduling, NOT for authorization.
  // Calling it here can leave the native module in a bad state and cause
  // requestAuthorization() to throw silently, preventing the dialog from appearing.
  try {
    const status = await ak.requestAuthorization();
    console.log("[AlarmKit] requestAuthorization status:", status);
    return status;
  } catch (error) {
    console.error("[AlarmKit] requestAuthorization threw:", error);
    return "denied";
  }
}

/**
 * Schedule (or reschedule) an alarm via AlarmKit on iOS.
 *
 * Lifecycle:
 *  1. Ensures AlarmKit is configured (synchronous configure() singleton).
 *  2. Unless skipAuth=true, requests Alarms authorization — this triggers the
 *     iOS system prompt on the first alarm save. Returns "denied" if the user
 *     refuses; the caller should surface a clear UI message.
 *  3. Cancels any existing AlarmKit alarm for this app alarm ID.
 *  4. Schedules a repeating or one-off alarm.
 *  5. Persists the authorization status (denied flag) for passive checks.
 *
 * Returns "ok" on success, "denied" if permission is denied, "unavailable" on
 * non-iOS, or "error" on unexpected failure.
 */
export async function scheduleAlarmKit(
  alarm: Alarm,
  { skipAuth = false }: ScheduleAlarmKitOptions = {}
): Promise<AlarmKitScheduleResult> {
  const ak = getAk();
  if (!ak) return "unavailable";
  if (!ensureConfigured()) return "error";

  if (!skipAuth) {
    let authStatus: AuthorizationStatus;
    try {
      authStatus = await ak.requestAuthorization();
    } catch {
      authStatus = "denied";
    }
    if (authStatus === "authorized") {
      // User has (re-)authorized — clear any stale denied flag.
      AsyncStorage.removeItem(AK_AUTH_DENIED_KEY).catch(() => {});
    } else {
      // denied or notDetermined: persist denied flag so passive checks reflect it.
      AsyncStorage.setItem(AK_AUTH_DENIED_KEY, "true").catch(() => {});
      return "denied";
    }
  }

  // Cancel any previously scheduled AlarmKit alarm for this app alarm ID,
  // including the wake-up check secondary alarm if one was scheduled.
  await Promise.all([cancelAlarmKit(alarm.id), cancelAlarmKit(`${alarm.id}_wakeup`)]);
  if (!alarm.enabled) return "ok";

  const hour24 = alarm.isPM
    ? alarm.hour === 12
      ? 12
      : alarm.hour + 12
    : alarm.hour === 12
    ? 0
    : alarm.hour;

  const title = "Bible Wake";
  const soundName = soundNameFromSoundId(alarm.soundId);

  // Respect scheduleType: "one-time" always takes the one-off path regardless
  // of which day toggles were last active.
  const isRepeating = alarm.scheduleType !== "one-time" && alarm.days.some(Boolean);

  // Bible Wake days array: index 0 = Sunday … 6 = Saturday
  // AlarmKit weekdays: 1 = Sunday … 7 = Saturday (iOS Calendar convention)
  const weekdays: number[] = [];
  for (let i = 0; i < 7; i++) {
    if (alarm.days[i]) weekdays.push(i + 1);
  }

  // Track the concrete next fire epoch for both branches so the wake-up
  // secondary alarm can be anchored exactly 10 minutes after the main alarm.
  let mainTargetEpoch: number | null = null;

  try {
    if (isRepeating) {
      const ok = await ak.scheduleRepeatingAlarm({
        id: alarm.id,
        hour: hour24,
        minute: alarm.minute,
        weekdays,
        title,
        soundName,
        launchAppOnDismiss: true,
        launchAppOnSnooze: true,
        dismissPayload: alarm.id,
        snoozePayload: alarm.id,
      });
      if (!ok) return "error";
      // Compute next concrete occurrence respecting the active weekdays so the
      // wake-up check fires exactly 10 min after the real next ring, not at a
      // wall-clock time that could precede the main alarm on non-active days.
      mainTargetEpoch = Math.floor(nextRepeatingOccurrence(hour24, alarm.minute, weekdays).getTime() / 1000);
    } else {
      const now = new Date();
      const target = new Date();
      target.setHours(hour24, alarm.minute, 0, 0);
      if (target <= now) {
        target.setDate(target.getDate() + 1);
      }
      const ok = await ak.scheduleAlarm({
        id: alarm.id,
        epochSeconds: Math.floor(target.getTime() / 1000),
        title,
        soundName,
        launchAppOnDismiss: true,
        launchAppOnSnooze: true,
        dismissPayload: alarm.id,
        snoozePayload: alarm.id,
      });
      if (!ok) return "error";
      mainTargetEpoch = Math.floor(target.getTime() / 1000);
    }
  } catch {
    return "error";
  }

  // Schedule a secondary wake-up check alarm exactly 10 minutes after the main
  // alarm's next fire time.  Uses a concrete epoch derived from mainTargetEpoch
  // so it always fires after the main alarm, on the same day, regardless of
  // whether the main alarm is one-time or repeating.
  if (alarm.wakeUpCheck && mainTargetEpoch !== null) {
    const wakeupId = `${alarm.id}_wakeup`;
    const wakeupEpoch = mainTargetEpoch + 600;
    ak.scheduleAlarm({
      id: wakeupId,
      epochSeconds: wakeupEpoch,
      title: "Bible Wake",
      soundName,
      launchAppOnDismiss: true,
      launchAppOnSnooze: true,
      dismissPayload: wakeupId,
      snoozePayload: wakeupId,
    })
      .then(async (ok) => {
        if (!ok) return;
        const pending = await loadPendingWakeups();
        pending[alarm.id] = wakeupEpoch;
        await savePendingWakeups(pending);
      })
      .catch(() => {});
  } else {
    clearPendingWakeUpWindow(alarm.id).catch(() => {});
  }

  return "ok";
}

/**
 * Finds the next concrete Date on which a repeating alarm would fire, given
 * a 24-hour time and a set of iOS weekdays (1=Sunday … 7=Saturday).
 * Searches up to 7 days ahead to find the next valid day.
 */
function nextRepeatingOccurrence(hour24: number, minute: number, weekdays: number[]): Date {
  const now = new Date();
  for (let daysAhead = 0; daysAhead <= 7; daysAhead++) {
    const candidate = new Date();
    candidate.setHours(hour24, minute, 0, 0);
    candidate.setDate(candidate.getDate() + daysAhead);
    // JS getDay(): 0=Sunday…6=Saturday → iOS weekday: 1=Sunday…7=Saturday
    const iosDay = candidate.getDay() + 1;
    if (weekdays.includes(iosDay) && candidate > now) {
      return candidate;
    }
  }
  // Fallback: one week from now at the same time (shouldn't be reached when
  // weekdays is non-empty, but avoids an undefined return).
  const fallback = new Date();
  fallback.setHours(hour24, minute, 0, 0);
  fallback.setDate(fallback.getDate() + 7);
  return fallback;
}

/**
 * Cancel an AlarmKit alarm by the app's alarm ID.
 * No-op if the platform is not iOS.
 */
export async function cancelAlarmKit(alarmId: string): Promise<void> {
  const ak = getAk();
  if (!ak) return;
  try {
    await ak.cancelAlarm(alarmId);
    // Ignore the boolean return — best-effort cancel; failure is non-fatal.
  } catch {}
}

/**
 * Returns the AlarmKit launch payload if the app was opened by an AlarmKit
 * alarm (dismiss or snooze action), or null otherwise.
 *
 * The payload's `alarmId` field is the same ID that was passed to
 * scheduleAlarm / scheduleRepeatingAlarm — no reverse-lookup needed.
 *
 * Must be called on the JS thread; safe to call on every app open.
 * The payload is cleared after retrieval (subsequent calls return null).
 */
export function getLaunchPayload(): LaunchPayload | null {
  const ak = getAk();
  if (!ak) return null;
  try {
    return ak.getLaunchPayload();
  } catch {
    return null;
  }
}
