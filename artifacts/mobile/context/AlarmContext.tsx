/**
 * AlarmContext — manages alarms and streaks.
 *
 * When the user is authenticated (session via AuthContext):
 *   - Alarms are read from / written to Supabase (public.alarms, public.streaks)
 *   - Falls back to AsyncStorage seamlessly on fetch errors
 *
 * When in guest mode (no session):
 *   - Reads/writes exclusively from AsyncStorage (original behaviour preserved)
 */

import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { AppState, type AppStateStatus, Platform } from "react-native";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/context/AuthContext";
import { pickRandomVerseBackground } from "@/lib/wakeHistory";
import {
  cancelAlarmNotifications,
  scheduleAlarmNotifications,
} from "@/lib/alarmScheduler";
import { consumeOneTimeAlarm } from "@/lib/androidAlarmLogic";
import { normalizeWakeUpChecks, normalizeAlarmChecks, configuredWakeUpChecks } from "@/lib/wakeUpChecks";
import {
  scheduleAlarmKit,
  cancelAlarmKit,
  clearPendingWakeUpWindow,
  requestAlarmKitPermission,
  type AlarmKitScheduleResult,
} from "@/lib/alarmKitScheduler";

export interface Alarm {
  id: string;
  hour: number;
  minute: number;
  isPM: boolean;
  days: boolean[];
  name: string;
  verseRef: string;
  verseText: string;
  enabled: boolean;
  alarmType?: "verse" | "normal";
  scheduleType?: "scheduled" | "one-time";
  wakeUpCheck?: boolean;
  wakeUpCheckTypes?: WakeUpCheckType[];
  wakeUpChecksConfigured?: boolean;
  mathDifficulty?: number;
  soundId?: string;
  verseMode?: "memory" | "declare";
  /** Supabase ID (uuid) — present when authenticated */
  supabaseId?: string;
  /** Linked background image id */
  verseBackgroundImageId?: string | null;
}

export type WakeUpCheckType = "typing" | "math" | "devotional";

const STORAGE_KEY = "@bible_wake_alarms";
const STREAK_KEY = "@bible_wake_streak";
const LONGEST_STREAK_KEY = "@bible_wake_longest_streak";
const LAST_WAKE_DATE_KEY = "@bible_wake_last_wake_date";
const COMPLETED_DATES_KEY = "@bible_wake_completed_dates";
/** Written for both guest and authenticated users so the background task can read it. */
export const ALARM_CACHE_KEY = "@bible_wake_alarms_cache";

function generateId(): string {
  return Date.now().toString() + Math.random().toString(36).substr(2, 9);
}


export interface AddAlarmResult {
  success: boolean;
  error?: string;
}

export interface AlarmScheduleResult {
  success: boolean;
  error?: string;
}

interface AlarmContextType {
  alarms: Alarm[];
  addAlarm: (alarm: Omit<Alarm, "id">) => Promise<AddAlarmResult>;
  updateAlarm: (id: string, updates: Partial<Alarm>) => Promise<AddAlarmResult>;
  deleteAlarm: (id: string) => void;
  toggleAlarm: (id: string) => Promise<AddAlarmResult>;
  markOneTimeAlarmConsumed: (id: string) => void;
  getNextAlarm: () => Alarm | null;
  streak: number;
  longestStreak: number;
  incrementStreak: (recitalSuccess?: boolean, onUpdated?: (newStreak: number) => void) => void;
  /** Whether alarms are loaded from their source (Supabase or AsyncStorage) */
  isLoaded: boolean;
  /**
   * iOS 26+: true when the user has denied the Alarms permission to AlarmKit.
   * Surface a settings sheet so the user can re-enable it.
   * Always false on Android.
   */
  alarmKitDenied: boolean;
  /** Call after the user dismisses the denied-permission sheet to reset the flag. */
  clearAlarmKitDenied: () => void;
  /**
   * iOS 26+: true when AlarmKit scheduling returned "error" or "unavailable" —
   * meaning configure() failed (App Group not set up) or the native module is
   * missing from the build. Alarms are saved but will not ring. Surface a
   * persistent banner on the Alarms tab so the user knows something is wrong.
   * Always false on Android.
   */
  alarmKitConfigureError: boolean;
  /** Dismiss the configure-error banner. */
  clearAlarmKitConfigureError: () => void;
  /**
   * Day-of-week indices (0=Sun … 6=Sat) where the user completed at least one
   * successful verse recital during the current Sun–Sat week.
   */
  completedDaysThisWeek: number[];
  /**
   * True when the authenticated alarms fetch from Supabase failed (network
   * error or non-empty error response) — as opposed to a legitimate "no
   * alarms yet" empty result. Distinguishing these matters: silently falling
   * back to (likely empty) AsyncStorage on a real error looked identical to
   * "you have no alarms," hiding real connectivity/auth problems from the
   * user. Surface a retry banner instead.
   */
  alarmsFetchError: boolean;
  /** Retry the authenticated alarms/streak fetch after alarmsFetchError. */
  retryLoadAlarms: () => void;
}

const AlarmContext = createContext<AlarmContextType>({
  alarms: [],
  addAlarm: () => Promise.resolve({ success: true }),
  updateAlarm: () => Promise.resolve({ success: true }),
  deleteAlarm: () => {},
  toggleAlarm: () => Promise.resolve({ success: true }),
  markOneTimeAlarmConsumed: () => {},
  getNextAlarm: () => null,
  streak: 1,
  longestStreak: 1,
  incrementStreak: (_recitalSuccess?: boolean, _onUpdated?: (newStreak: number) => void) => {},
  isLoaded: false,
  alarmKitDenied: false,
  clearAlarmKitDenied: () => {},
  alarmKitConfigureError: false,
  clearAlarmKitConfigureError: () => {},
  completedDaysThisWeek: [],
  alarmsFetchError: false,
  retryLoadAlarms: () => {},
});

// ── Supabase helpers ───────────────────────────────────────────────────────────

/** Map a Supabase alarms row → local Alarm type */
function rowToAlarm(row: Record<string, unknown>): Alarm {
  const wakeUpCheckTypes = configuredWakeUpChecks({
    wakeUpCheckTypes: row.wake_up_check_types,
    wakeUpCheck: row.wake_up_check === true,
    wakeUpChecksConfigured: row.wake_up_checks_configured === true,
  });

  return {
    id: (row.id as string) ?? generateId(),
    supabaseId: row.id as string,
    hour: row.hour as number,
    minute: row.minute as number,
    isPM: row.is_pm as boolean,
    days: (row.days as boolean[]) ?? [false, false, false, false, false, false, false],
    name: (row.name as string) ?? "",
    verseRef: (row.verse_ref as string) ?? "",
    verseText: (row.verse_text as string) ?? "",
    enabled: (row.enabled as boolean) ?? true,
    alarmType: (row.alarm_type as "verse" | "normal") ?? "verse",
    scheduleType: (row.schedule_type as "scheduled" | "one-time") ?? "scheduled",
    wakeUpCheck: row.wake_up_check === true,
    wakeUpCheckTypes,
    wakeUpChecksConfigured: row.wake_up_checks_configured === true,
    mathDifficulty:
      typeof row.math_difficulty === "number"
        ? Math.max(1, Math.min(6, Math.round(row.math_difficulty)))
        : 2,
    soundId: (row.sound_id as string | null) ?? undefined,
    verseMode: (row.verse_mode as "memory" | "declare" | null) ?? undefined,
    verseBackgroundImageId: (row.verse_background_image_id as string | null) ?? null,
  };
}

/** Map a local Alarm → Supabase insert/update payload */
function alarmToRow(alarm: Omit<Alarm, "id">, userId: string) {
  const wakeUpCheckTypes = alarm.alarmType === "normal"
    ? [] : normalizeWakeUpChecks(alarm.wakeUpCheckTypes);

  return {
    user_id: userId,
    name: alarm.name ?? null,
    hour: alarm.hour,
    minute: alarm.minute,
    is_pm: alarm.isPM,
    days: alarm.days,
    alarm_type: alarm.alarmType ?? "verse",
    schedule_type: alarm.scheduleType ?? "scheduled",
    enabled: alarm.enabled,
    verse_ref: alarm.verseRef ?? null,
    verse_text: alarm.verseText ?? null,
    verse_mode: alarm.verseMode ?? null,
    sound_id: alarm.soundId ?? null,
    wake_up_check: alarm.wakeUpCheck ?? false,
    wake_up_check_types: wakeUpCheckTypes,
    wake_up_checks_configured: alarm.wakeUpChecksConfigured ?? false,
    math_difficulty: alarm.mathDifficulty ?? 2,
    verse_background_image_id: alarm.verseBackgroundImageId ?? null,
  };
}

// ── Provider ──────────────────────────────────────────────────────────────────

// AsyncStorage key that marks the one-time legacy iOS notification migration as done.
const LEGACY_NOTIF_MIGRATION_KEY = "@legacy_notif_migration_alarmkit_v1";

/**
 * One-time migration for iOS: when upgrading from a pre-AlarmKit build, cancel
 * all previously scheduled expo-notifications alarms so they don't double-fire
 * alongside AlarmKit alarms.  Guarded by AsyncStorage so it runs exactly once.
 */
async function cancelLegacyIosNotifications(): Promise<void> {
  if (Platform.OS !== "ios") return;
  try {
    const done = await AsyncStorage.getItem(LEGACY_NOTIF_MIGRATION_KEY);
    if (done) return;
    await Notifications.cancelAllScheduledNotificationsAsync();
    await AsyncStorage.setItem(LEGACY_NOTIF_MIGRATION_KEY, "done");
  } catch {
    // Non-fatal — worst case, duplicate notifications fire until next launch.
  }
}

function cancelForPlatform(alarmId: string): Promise<void> {
  if (Platform.OS === "ios") {
    // Belt-and-suspenders: cancel both AlarmKit UUID and any legacy notification
    // IDs for this alarm.  Keeps delete/update/toggle safe during the migration
    // window when an old notification may still be scheduled for the same alarm.
    // Also clears the tracked pending wake-up window so a stale entry can't
    // block a future reschedule for an alarm that no longer exists/is disabled.
    return Promise.all([
      cancelAlarmKit(alarmId),
      cancelAlarmKit(`${alarmId}_wakeup`),
      cancelAlarmNotifications(alarmId),
      clearPendingWakeUpWindow(alarmId),
    ]).then(() => {});
  }
  // cancelAlarmNotifications (Android) already cancels the "_wakeup" follow-up
  // notification and clears its own pending-window tracking internally.
  return cancelAlarmNotifications(alarmId);
}

// ── Week helpers ───────────────────────────────────────────────────────────────

/** Returns ISO strings for the start (Sunday 00:00) and end (next Sunday 00:00) of the current week. */
function getWeekRange(): { start: string; end: string } {
  const now = new Date();
  const weekStart = new Date(now);
  weekStart.setDate(now.getDate() - now.getDay());
  weekStart.setHours(0, 0, 0, 0);
  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekStart.getDate() + 7);
  return { start: weekStart.toISOString(), end: weekEnd.toISOString() };
}

/** Returns the "YYYY-MM-DD" strings for [weekStart, weekEnd) — used to filter guest AsyncStorage dates. */
function getWeekDateStrings(): string[] {
  const now = new Date();
  const weekStart = new Date(now);
  weekStart.setDate(now.getDate() - now.getDay());
  const dates: string[] = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(weekStart);
    d.setDate(weekStart.getDate() + i);
    dates.push(d.toISOString().split("T")[0]);
  }
  return dates;
}

export function AlarmProvider({ children }: { children: React.ReactNode }) {
  // Auth state is resolved once, canonically, in AuthContext (which drives
  // navigation). Deriving userId from it here — instead of running an
  // independent getSession()/onAuthStateChange listener — guarantees this
  // provider always agrees with AuthContext, even in the edge cases (long
  // background token refresh, notification-triggered cold launch) where a
  // second independent listener could resolve late or inconsistently.
  const { user } = useAuth();
  const userId = user?.id ?? null;

  const [alarms, setAlarms] = useState<Alarm[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [streak, setStreak] = useState(0);
  const [longestStreak, setLongestStreak] = useState(0);
  const [lastWakeDate, setLastWakeDate] = useState<string | null>(null);
  const [alarmKitDenied, setAlarmKitDenied] = useState(false);
  const [alarmKitConfigureError, setAlarmKitConfigureError] = useState(false);
  const [completedDaysThisWeek, setCompletedDaysThisWeek] = useState<number[]>([]);
  const [alarmsFetchError, setAlarmsFetchError] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);

  // Refs that always hold the latest state values so the AppState handler can
  // read them without stale closure issues (avoids re-subscribing on every change).
  const lastWakeDateRef = useRef<string | null>(null);
  const userIdRef = useRef<string | null>(null);

  useEffect(() => { lastWakeDateRef.current = lastWakeDate; }, [lastWakeDate]);
  useEffect(() => { userIdRef.current = userId; }, [userId]);

  // ── iOS legacy notification migration (runs once on first AlarmKit launch) ────
  useEffect(() => {
    cancelLegacyIosNotifications();
  }, []);

  // ── Load alarms (Supabase when authed, AsyncStorage in guest mode) ───────────
  //
  // IMPORTANT: a real Supabase error (network failure, RLS/auth issue, etc.)
  // must NOT be treated the same as "this account legitimately has zero
  // alarms." Previously, any error silently fell back to AsyncStorage (which
  // is empty for most authenticated users, since their alarms live in
  // Supabase) — producing an indistinguishable "no alarms" UI whether the
  // fetch failed or genuinely succeeded with zero rows. That masked real
  // outages/bugs as "your data is gone." Now a real error sets
  // `alarmsFetchError` and leaves the previous alarms state untouched so the
  // UI can show a retry banner instead of a false-empty state.
  useEffect(() => {
    setLoaded(false);
    setAlarmsFetchError(false);

    if (userId) {
      // Authenticated — load from Supabase
      Promise.resolve(
        supabase
          .from("alarms")
          .select("*")
          .eq("user_id", userId)
          .order("created_at", { ascending: true })
      )
        .then(({ data, error }) => {
          if (error) {
            console.warn("[BibleWake] Failed to load alarms from Supabase:", error);
            setAlarmsFetchError(true);
            return;
          }
          setAlarms(data && data.length > 0 ? data.map(rowToAlarm) : []);
        })
        .catch((err) => {
          console.warn("[BibleWake] Failed to load alarms from Supabase (network):", err);
          setAlarmsFetchError(true);
        })
        .finally(() => setLoaded(true));

      // Load streak from Supabase. PGRST116 ("no rows returned") from
      // `.single()` is expected for a brand-new account with no streak row
      // yet — not a real error — so it must not trip the error path.
      Promise.resolve(
        supabase
          .from("streaks")
          .select("current_streak, longest_streak, last_wake_date")
          .eq("user_id", userId)
          .single()
      )
        .then(({ data, error }) => {
          if (error && error.code !== "PGRST116") {
            console.warn("[BibleWake] Failed to load streak from Supabase:", error);
            return;
          }
          if (data) {
            setStreak(data.current_streak ?? 0);
            setLongestStreak(data.longest_streak ?? 0);
            if (data.last_wake_date) {
              const lwd = data.last_wake_date as string;
              setLastWakeDate(lwd);
              // Keep AsyncStorage in sync so the foreground handler has a
              // reliable fallback regardless of auth mode.
              AsyncStorage.setItem(LAST_WAKE_DATE_KEY, lwd).catch(() => {});
            }
          }
        })
        .catch((err) => {
          console.warn("[BibleWake] Failed to load streak from Supabase (network):", err);
        });
    } else {
      // Guest mode — AsyncStorage
      Promise.all([
        AsyncStorage.getItem(STORAGE_KEY),
        AsyncStorage.getItem(STREAK_KEY),
        AsyncStorage.getItem(LONGEST_STREAK_KEY),
        AsyncStorage.getItem(LAST_WAKE_DATE_KEY),
      ])
        .then(([data, streakVal, longestVal, lastWakeDateVal]) => {
          setAlarms(data ? (JSON.parse(data) as Alarm[]).map(normalizeAlarmChecks) : []);
          if (streakVal !== null) setStreak(parseInt(streakVal, 10));
          if (longestVal !== null) setLongestStreak(parseInt(longestVal, 10));
          if (lastWakeDateVal !== null) setLastWakeDate(lastWakeDateVal);
        })
        .catch(() => setAlarms([]))
        .finally(() => setLoaded(true));
    }
  }, [userId, reloadNonce]);

  const retryLoadAlarms = useCallback(() => {
    setReloadNonce((n) => n + 1);
  }, []);

  // ── Persist to AsyncStorage when in guest mode ───────────────────────────────
  useEffect(() => {
    if (loaded && !userId) {
      AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(alarms)).catch(() => {});
    }
  }, [alarms, loaded, userId]);

  // ── Streak decay + completed-days refresh on foreground ──────────────────────
  //
  // Runs once after data is loaded, then on every transition to "active" so the
  // streak and dots stay accurate even if the app has been in the background for
  // multiple days without being remounted.
  useEffect(() => {
    if (!loaded) return;

    // Capture current values in a ref-stable way for the AppState handler.
    // We re-read them inside the handler via closure so we get the latest values
    // without needing to re-subscribe on every change.
    const runChecks = (currentLastWakeDate: string | null, currentUserId: string | null) => {
      // ── 1. Streak decay ──────────────────────────────────────────────────────
      const today = new Date().toISOString().split("T")[0];
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      const yesterdayStr = yesterday.toISOString().split("T")[0];

      if (
        currentLastWakeDate &&
        currentLastWakeDate !== today &&
        currentLastWakeDate !== yesterdayStr
      ) {
        setStreak(0);
        AsyncStorage.setItem(STREAK_KEY, "0").catch(() => {});

        if (currentUserId) {
          Promise.resolve(
            supabase.from("streaks").upsert(
              {
                user_id: currentUserId,
                current_streak: 0,
                updated_at: new Date().toISOString(),
              },
              { onConflict: "user_id" }
            )
          ).catch(() => {});
        }
      }

      // ── 2. Completed-days refresh ────────────────────────────────────────────
      if (currentUserId) {
        const { start, end } = getWeekRange();
        Promise.resolve(
          supabase
            .from("wake_history")
            .select("dismissed_at")
            .eq("user_id", currentUserId)
            .eq("recital_success", true)
            .gte("dismissed_at", start)
            .lt("dismissed_at", end)
        )
          .then(({ data }) => {
            const indices = Array.from(
              new Set(
                (data ?? []).map((row) => new Date(row.dismissed_at as string).getDay())
              )
            );
            setCompletedDaysThisWeek(indices);
          })
          .catch(() => {});
      } else {
        AsyncStorage.getItem(COMPLETED_DATES_KEY)
          .then((raw) => {
            const stored: string[] = raw ? JSON.parse(raw) : [];
            const weekDates = new Set(getWeekDateStrings());
            const indices = Array.from(
              new Set(
                stored
                  .filter((d) => weekDates.has(d))
                  .map((d) => new Date(d).getDay())
              )
            );
            setCompletedDaysThisWeek(indices);
          })
          .catch(() => setCompletedDaysThisWeek([]));
      }
    };

    // Run immediately when data is ready or auth state changes
    runChecks(lastWakeDate, userId);

    // Re-run every time the app comes to foreground.
    // Reads from refs so it always gets the latest React state regardless of
    // when the subscription was created — avoids the AsyncStorage-not-written
    // problem for authenticated users (whose last_wake_date comes from Supabase).
    const subscription = AppState.addEventListener(
      "change",
      (nextState: AppStateStatus) => {
        if (nextState === "active") {
          runChecks(lastWakeDateRef.current, userIdRef.current);
        }
      }
    );

    return () => subscription.remove();
  }, [loaded, lastWakeDate, userId]);

  // ── Universal alarm cache (for both auth modes) ───────────────────────────
  // The background fetch task reads from ALARM_CACHE_KEY since authenticated
  // users don't have their alarms persisted to STORAGE_KEY.
  useEffect(() => {
    if (loaded) {
      AsyncStorage.setItem(ALARM_CACHE_KEY, JSON.stringify(alarms)).catch(() => {});
    }
  }, [alarms, loaded]);

  // ── Streak (local + Supabase) ─────────────────────────────────────────────────
  const incrementStreak = useCallback((recitalSuccess?: boolean, onUpdated?: (newStreak: number) => void) => {
    // Guard: only verse alarms with a passed recital increment the streak
    if (recitalSuccess === false) return;

    const today = new Date().toISOString().split("T")[0];

    // Same-day guard: if already incremented today, skip to avoid double-counting
    if (lastWakeDate === today) return;

    // Update lastWakeDate immediately to prevent races
    setLastWakeDate(today);
    AsyncStorage.setItem(LAST_WAKE_DATE_KEY, today).catch(() => {});

    // Mark today as completed in the week dots
    const todayDayIndex = new Date().getDay();
    setCompletedDaysThisWeek((prev) => {
      if (prev.includes(todayDayIndex)) return prev;
      return [...prev, todayDayIndex];
    });

    // Guest mode: persist completed date to AsyncStorage (current week only)
    if (!userId) {
      AsyncStorage.getItem(COMPLETED_DATES_KEY)
        .then((raw) => {
          const stored: string[] = raw ? JSON.parse(raw) : [];
          if (!stored.includes(today)) {
            const weekDates = new Set(getWeekDateStrings());
            const updated = [...stored.filter((d) => weekDates.has(d)), today];
            AsyncStorage.setItem(COMPLETED_DATES_KEY, JSON.stringify(updated)).catch(() => {});
          }
        })
        .catch(() => {});
    }

    setStreak((prev) => {
      const next = prev + 1;

      // Update local storage (guest mode fallback)
      AsyncStorage.setItem(STREAK_KEY, String(next)).catch(() => {});

      setLongestStreak((longest) => {
        const newLongest = next > longest ? next : longest;
        AsyncStorage.setItem(LONGEST_STREAK_KEY, String(newLongest)).catch(() => {});

        // Update Supabase streak if authenticated
        if (userId) {
          Promise.resolve(
            supabase.from("streaks").upsert(
              {
                user_id: userId,
                current_streak: next,
                longest_streak: newLongest,
                last_wake_date: today,
                updated_at: new Date().toISOString(),
              },
              { onConflict: "user_id" }
            )
          ).catch(() => {});
        }

        return newLongest;
      });
      onUpdated?.(next);
      return next;
    });
  }, [userId, lastWakeDate]);

  // ── Unified platform scheduling (inside provider — can access setAlarmKitDenied) ──
  // Used by all user-initiated scheduling paths: addAlarm, updateAlarm, toggleAlarm.
  // On iOS, calls scheduleAlarmKit (which requests authorization on first call) and
  // surfaces alarmKitDenied=true when the user has denied Alarms permission.
  const scheduleOnPlatform = useCallback(async (alarm: Alarm): Promise<AlarmScheduleResult> => {
    if (Platform.OS === "ios") {
      const result: AlarmKitScheduleResult = await scheduleAlarmKit(alarm).catch(
        () => "error" as AlarmKitScheduleResult
      );
      if (result === "denied") {
        setAlarmKitDenied(true);
        return { success: false, error: "Alarm permission is required." };
      } else if (result === "error" || result === "unavailable") {
        // "error"       → configure() returned false (App Group not registered in
        //                 the provisioning profile — one-time manual setup needed).
        // "unavailable" → native module missing from the build (should not happen
        //                 on a production device build, but surfaces gracefully).
        // In both cases the alarm is saved but will not ring. Surface a persistent
        // banner instead of a transient Alert so the user can see the state at any
        // time without dismissing something.
        setAlarmKitConfigureError(true);
        return { success: false, error: "AlarmKit could not schedule this alarm." };
      }
      return { success: true };
    } else {
      try {
        await scheduleAlarmNotifications(alarm);
        return { success: true };
      } catch (error) {
        return {
          success: false,
          error:
            error instanceof Error
              ? error.message
              : "Android could not schedule this alarm.",
        };
      }
    }
  }, []);

  // ── CRUD operations ───────────────────────────────────────────────────────────

  const addAlarm = useCallback(
    async (alarm: Omit<Alarm, "id">): Promise<AddAlarmResult> => {
      // ── Permission gate ──────────────────────────────────────────────────────
      // Check before persisting: a denied permission means the alarm would
      // silently never fire, which is worse than blocking the save.
      if (Platform.OS === "ios") {
        const status = await requestAlarmKitPermission();
        if (status === "denied") {
          setAlarmKitDenied(true);
          return {
            success: false,
            error:
              "Alarm permission is required. Please allow Alarms for Bible Wake in Settings so your alarm can wake you up.",
          };
        }
      } else if (Platform.OS === "android") {
        const { status } = await Notifications.requestPermissionsAsync();
        if (status !== "granted") {
          return {
            success: false,
            error:
              "Notification permission is required to schedule alarms. Please allow notifications for Bible Wake in Settings.",
          };
        }
      }

      let newAlarm: Alarm;

      if (userId) {
        // If this is a verse alarm, try to pick a random background image
        let verseBackgroundImageId = alarm.verseBackgroundImageId ?? null;
        if (alarm.alarmType === "verse" && alarm.verseRef && !verseBackgroundImageId) {
          verseBackgroundImageId = await pickRandomVerseBackground();
        }

        const row = alarmToRow(
          { ...alarm, verseBackgroundImageId },
          userId
        );
        const { data, error } = await supabase
          .from("alarms")
          .insert(row)
          .select()
          .single();

        if (!error && data) {
          newAlarm = rowToAlarm(data);
          const scheduled = await scheduleOnPlatform(newAlarm);
          if (!scheduled.success) {
            await supabase.from("alarms").delete().eq("id", newAlarm.id).eq("user_id", userId);
            return { success: false, error: scheduled.error };
          }
          setAlarms((prev) => [...prev, newAlarm]);
          return { success: true };
        }
      }

      // Guest mode or Supabase error — local only
      newAlarm = { ...alarm, id: generateId() };
      const scheduled = await scheduleOnPlatform(newAlarm);
      if (!scheduled.success) {
        return { success: false, error: scheduled.error };
      }
      setAlarms((prev) => [...prev, newAlarm]);
      return { success: true };
    },
    [userId, scheduleOnPlatform]
  );

  const updateAlarm = useCallback(
    async (id: string, updates: Partial<Alarm>): Promise<AddAlarmResult> => {
      // ── Permission gate (same as addAlarm) ──────────────────────────────────
      if (Platform.OS === "ios") {
        const status = await requestAlarmKitPermission();
        if (status === "denied") {
          setAlarmKitDenied(true);
          return {
            success: false,
            error:
              "Alarm permission is required. Please allow Alarms for Bible Wake in Settings so your alarm can wake you up.",
          };
        }
      } else if (Platform.OS === "android") {
        const { status } = await Notifications.requestPermissionsAsync();
        if (status !== "granted") {
          return {
            success: false,
            error:
              "Notification permission is required to schedule alarms. Please allow notifications for Bible Wake in Settings.",
          };
        }
      }

      const existing = alarms.find((a) => a.id === id);
      if (!existing) return { success: false, error: "Alarm no longer exists." };
      const alarmToSchedule = normalizeAlarmChecks({ ...existing, ...updates });
      const scheduled = await scheduleOnPlatform(alarmToSchedule);
      if (!scheduled.success) return { success: false, error: scheduled.error };

      if (userId) {
        // Convert camelCase updates to snake_case for Supabase
        const patch: Record<string, unknown> = {};
        if ("name" in updates) patch.name = updates.name;
        if ("hour" in updates) patch.hour = updates.hour;
        if ("minute" in updates) patch.minute = updates.minute;
        if ("isPM" in updates) patch.is_pm = updates.isPM;
        if ("days" in updates) patch.days = updates.days;
        if ("alarmType" in updates) patch.alarm_type = updates.alarmType;
        if ("scheduleType" in updates) patch.schedule_type = updates.scheduleType;
        if ("enabled" in updates) patch.enabled = updates.enabled;
        if ("verseRef" in updates) patch.verse_ref = updates.verseRef;
        if ("verseText" in updates) patch.verse_text = updates.verseText;
        if ("verseMode" in updates) patch.verse_mode = updates.verseMode;
        if ("soundId" in updates) patch.sound_id = updates.soundId;
        if ("wakeUpCheckTypes" in updates) {
          patch.wake_up_check_types = normalizeWakeUpChecks(updates.wakeUpCheckTypes);
        }
        if ("wakeUpCheck" in updates) patch.wake_up_check = updates.wakeUpCheck;
        if ("wakeUpChecksConfigured" in updates)
          patch.wake_up_checks_configured = updates.wakeUpChecksConfigured;
        if ("mathDifficulty" in updates)
          patch.math_difficulty = updates.mathDifficulty ?? 2;
        if ("verseBackgroundImageId" in updates)
          patch.verse_background_image_id = updates.verseBackgroundImageId;

        if (Object.keys(patch).length > 0) {
          try {
            const { error } = await supabase
              .from("alarms")
              .update(patch)
              .eq("id", id)
              .eq("user_id", userId)
              .select("id")
              .single();
            if (error) throw error;
          } catch {
            await scheduleOnPlatform(existing);
            return { success: false, error: "Couldn't save your alarm changes. Check your connection and database migrations, then try again." };
          }
        }
      }

      setAlarms((prev) => prev.map((a) => (a.id === id ? alarmToSchedule : a)));
      return { success: true };
    },
    [alarms, userId, scheduleOnPlatform]
  );

  const deleteAlarm = useCallback(
    (id: string) => {
      setAlarms((prev) => prev.filter((a) => a.id !== id));
      cancelForPlatform(id).catch(() => {});

      if (userId) {
        Promise.resolve(
          supabase
            .from("alarms")
            .delete()
            .eq("id", id)
            .eq("user_id", userId)
        ).catch(() => {});
      }
    },
    [userId]
  );

  const toggleAlarm = useCallback(
    async (id: string): Promise<AddAlarmResult> => {
      const existing = alarms.find((a) => a.id === id);
      if (!existing) return { success: false, error: "Alarm no longer exists." };
      const alarmToSchedule = { ...existing, enabled: !existing.enabled };
      const scheduled = await scheduleOnPlatform(alarmToSchedule);
      if (!scheduled.success) return { success: false, error: scheduled.error };
      setAlarms((prev) => prev.map((a) => (a.id === id ? alarmToSchedule : a)));
      if (alarmToSchedule) {
        if (userId) {
          Promise.resolve(
            supabase
              .from("alarms")
              .update({ enabled: alarmToSchedule.enabled })
              .eq("id", id)
              .eq("user_id", userId)
          ).catch(() => {});
        }
      }
      return { success: true };
    },
    [alarms, userId, scheduleOnPlatform]
  );

  const markOneTimeAlarmConsumed = useCallback(
    (id: string) => {
      setAlarms((prev) =>
        prev.map((alarm) => (alarm.id === id ? consumeOneTimeAlarm(alarm) : alarm))
      );
      if (userId) {
        void Promise.resolve(
          supabase
            .from("alarms")
            .update({ enabled: false })
            .eq("id", id)
            .eq("user_id", userId)
        ).catch(() => {});
      }
    },
    [userId]
  );

  const getNextAlarm = useCallback((): Alarm | null => {
    const enabled = alarms.filter((a) => a.enabled);
    if (!enabled.length) return null;
    const now = new Date();
    const todayDay = now.getDay();
    let earliest: Alarm | null = null;
    let earliestMinutes = Infinity;
    for (const alarm of enabled) {
      const alarmHour24 = alarm.isPM
        ? alarm.hour === 12
          ? 12
          : alarm.hour + 12
        : alarm.hour === 12
        ? 0
        : alarm.hour;
      const alarmTotalMins = alarmHour24 * 60 + alarm.minute;
      const nowMins = now.getHours() * 60 + now.getMinutes();
      for (let d = 0; d < 7; d++) {
        const dayIndex = (todayDay + d) % 7;
        if (!alarm.days[dayIndex] && alarm.days.some(Boolean)) continue;
        if (!alarm.days.some(Boolean)) {
          const diff =
            d === 0
              ? alarmTotalMins > nowMins
                ? alarmTotalMins - nowMins
                : 1440 - nowMins + alarmTotalMins
              : d * 1440 + alarmTotalMins;
          if (diff < earliestMinutes) {
            earliestMinutes = diff;
            earliest = alarm;
          }
          break;
        }
        const diff =
          d === 0 && alarmTotalMins > nowMins
            ? alarmTotalMins - nowMins
            : d * 1440 + alarmTotalMins - (d === 0 ? nowMins : 0);
        if (diff < earliestMinutes) {
          earliestMinutes = diff;
          earliest = alarm;
        }
        break;
      }
    }
    return earliest;
  }, [alarms]);

  return (
    <AlarmContext.Provider
      value={{
        alarms,
        addAlarm,
        updateAlarm,
        deleteAlarm,
        toggleAlarm,
      markOneTimeAlarmConsumed,
        getNextAlarm,
        streak,
        longestStreak,
        incrementStreak,
        isLoaded: loaded,
        alarmKitDenied,
        clearAlarmKitDenied: () => setAlarmKitDenied(false),
        alarmKitConfigureError,
        clearAlarmKitConfigureError: () => setAlarmKitConfigureError(false),
        completedDaysThisWeek,
        alarmsFetchError,
        retryLoadAlarms,
      }}
    >
      {children}
    </AlarmContext.Provider>
  );
}

export function useAlarms() {
  return useContext(AlarmContext);
}
