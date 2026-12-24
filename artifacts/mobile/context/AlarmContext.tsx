/**
 * AlarmContext — manages alarms. Streaks are the server's (settlement, QA-03).
 *
 * When the user is authenticated (session via AuthContext):
 *   - Alarms are read from / written to Supabase (public.alarms)
 *   - Falls back to AsyncStorage seamlessly on fetch errors
 *
 * When in guest mode (no session):
 *   - Reads/writes exclusively from AsyncStorage (original behaviour preserved)
 */

import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Crypto from "expo-crypto";
import * as Notifications from "expo-notifications";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useLayoutEffect,
  useMemo,
  useState,
} from "react";
import { Platform } from "react-native";
import { supabase } from "@/lib/supabase";
import { finishDeletes, setDeleted, withUsableId } from "@/lib/alarm/savedAlarms";
import { onAlarmsMoved } from "@/lib/alarm/moveAlarms";
import { encodeRecoveryCache } from "@/lib/alarm/recoveryCache";
import { readUnsaved, saveUnsaved, withUnsaved, writeUnsaved } from "@/lib/alarm/unsavedAlarms";
import { useAuth } from "@/context/AuthContext";
import { pickRandomVerseBackground } from "@/lib/wakeHistory";
import { withWebVerse } from "@/features/learn/alarmVerses";
import { restoreAfterSignOut } from "@/lib/alarm/signOut";
import {
  cancelAlarmNotifications,
  scheduleAlarmNotifications,
} from "@/lib/alarmScheduler";
import { consumeOneTimeAlarm } from "@/lib/androidAlarmLogic";
import { normalizeAlarmChecks, configuredWakeUpChecks, wakeUpCheckRowSettings } from "@/lib/wakeUpChecks";
import {
  scheduleAlarmKit,
  cancelAlarmKit,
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
/** Written for both guest and authenticated users so the background task can read it. */
export const ALARM_CACHE_KEY = "@bible_wake_alarms_cache";

/** Always a UUID: AlarmKit refuses anything else, and occurrence ids are derived from it. */
function generateId(): string {
  return Crypto.randomUUID().toLowerCase();
}


export interface AddAlarmResult {
  alarmId?: string;
  success: boolean;
  error?: string;
}

export interface AlarmScheduleResult {
  success: boolean;
  error?: string;
}

interface AlarmContextType {
  alarms: Alarm[];
  addAlarm: (alarm: Omit<Alarm, "id">, registration?: { id: string; owner: string }) => Promise<AddAlarmResult>;
  updateAlarm: (id: string, updates: Partial<Alarm>) => Promise<AddAlarmResult>;
  /** Succeeds only once the phone has let go of the alarm. On failure it stays listed (`undeletedIds`). */
  deleteAlarm: (id: string) => Promise<AddAlarmResult>;
  /** Alarms the user deleted that the phone may still ring. */
  undeletedIds: ReadonlySet<string>;
  toggleAlarm: (id: string) => Promise<AddAlarmResult>;
  markOneTimeAlarmConsumed: (id: string) => void;
  getNextAlarm: () => Alarm | null;
  /**
   * Whether the alarms for the current sign-in state have finished loading from their source
   * (Supabase or AsyncStorage), successfully or not (`alarmsFetchError`). False while auth is
   * still resolving and while a load for an earlier user is the last one that finished, so the
   * ringing screen can tell "no record yet" from "no record" (QA-11d).
   */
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
   * True when the authenticated alarms fetch from Supabase failed (network
   * error or non-empty error response) — as opposed to a legitimate "no
   * alarms yet" empty result. Distinguishing these matters: silently falling
   * back to (likely empty) AsyncStorage on a real error looked identical to
   * "you have no alarms," hiding real connectivity/auth problems from the
   * user. Surface a retry banner instead.
   */
  alarmsFetchError: boolean;
  /** Retry the authenticated alarms fetch after alarmsFetchError. */
  retryLoadAlarms: () => void;
}

const AlarmContext = createContext<AlarmContextType>({
  alarms: [],
  addAlarm: () => Promise.resolve({ success: true }),
  updateAlarm: () => Promise.resolve({ success: true }),
  deleteAlarm: () => Promise.resolve({ success: true }),
  undeletedIds: new Set(),
  toggleAlarm: () => Promise.resolve({ success: true }),
  markOneTimeAlarmConsumed: () => {},
  getNextAlarm: () => null,
  isLoaded: false,
  alarmKitDenied: false,
  clearAlarmKitDenied: () => {},
  alarmKitConfigureError: false,
  clearAlarmKitConfigureError: () => {},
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
    wakeUpCheckTypes,
    wakeUpChecksConfigured: true,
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
    ...wakeUpCheckRowSettings(alarm),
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
    return Promise.all([
      cancelAlarmKit(alarmId),
      cancelAlarmKit(`${alarmId}_wakeup`),
      cancelAlarmNotifications(alarmId),
    ]).then(() => {});
  }
  // Also cancels old notification IDs retained from previous app versions.
  return cancelAlarmNotifications(alarmId);
}

/** Saves an alarm the phone already has. False when it couldn't (offline), never throws. */
async function saveRow(alarm: Alarm, userId: string): Promise<boolean> {
  try {
    const { error } = await supabase.from("alarms").upsert({ ...alarmToRow(alarm, userId), id: alarm.id }, { onConflict: "id" });
    return !error;
  } catch {
    return false;
  }
}

/** Sets a saved alarm on this phone without asking for anything. */
async function rearm(alarm: Alarm): Promise<void> {
  if (Platform.OS === "ios") await scheduleAlarmKit(alarm, { skipAuth: true });
  else await scheduleAlarmNotifications(alarm);
}

/** Deletes the account's copy. False when it couldn't (offline), never throws. */
async function dropRow(id: string, userId: string): Promise<boolean> {
  try {
    const { error } = await supabase.from("alarms").delete().eq("id", id).eq("user_id", userId);
    return !error;
  } catch {
    return false;
  }
}

// ── Week helpers ───────────────────────────────────────────────────────────────

/** Returns ISO strings for the start (Sunday 00:00) and end (next Sunday 00:00) of the current week. */

/** Returns the "YYYY-MM-DD" strings for [weekStart, weekEnd) — used to filter guest AsyncStorage dates. */

export function AlarmProvider({ children }: { children: React.ReactNode }) {
  // Auth state is resolved once, canonically, in AuthContext (which drives
  // navigation). Deriving userId from it here — instead of running an
  // independent getSession()/onAuthStateChange listener — guarantees this
  // provider always agrees with AuthContext, even in the edge cases (long
  // background token refresh, notification-triggered cold launch) where a
  // second independent listener could resolve late or inconsistently.
  const { user, isLoading: authLoading } = useAuth();
  const userId = user?.id ?? null;
  const generation = useMemo(() => ({userId}), [userId]);
  const currentGeneration = useRef<typeof generation | null>(generation);
  useLayoutEffect(() => {
    currentGeneration.current = generation;
    return () => { currentGeneration.current = null; };
  }, [generation]);

  const [alarms, setAlarms] = useState<Alarm[]>([]);
  const [loaded, setLoaded] = useState(false);
  /** The user (null: guest) whose load last finished; isLoaded is only true for the current one. */
  const [loadedFor, setLoadedFor] = useState<string | null | undefined>(undefined);
  const ownerRef = useRef(userId);
  const [alarmKitDenied, setAlarmKitDenied] = useState(false);
  const [alarmKitConfigureError, setAlarmKitConfigureError] = useState(false);
  const [alarmsFetchError, setAlarmsFetchError] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  /** Alarms this phone rings that the account doesn't have yet. */
  const unsaved = useRef<ReadonlySet<string>>(new Set());
  const [undeletedIds, setUndeletedIds] = useState<ReadonlySet<string>>(new Set());
  const markUndeleted = useCallback((id: string, failed: boolean) => {
    setUndeletedIds((ids) => {
      if (ids.has(id) === failed) return ids;
      const next = new Set(ids);
      if (failed) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);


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
    // A load for an earlier user (or an earlier retry) that finishes late must not overwrite this one.
    let live = true;
    const finish = () => {
      if (!live) return;
      setLoaded(true);
      setLoadedFor(userId);
    };
    if (ownerRef.current !== userId) {
      ownerRef.current = userId;
      setAlarms([]);
      setUndeletedIds(new Set());
      unsaved.current = new Set();
    }
    setLoaded(false);
    setAlarmsFetchError(false);

    if (userId) {
      // The account can't be reached: the alarms only this phone knows about still ring, so show them.
      const failed = async () => {
        const waiting = await readUnsaved<Alarm>(AsyncStorage, userId);
        if (!live) return;
        unsaved.current = new Set(waiting.map((a) => a.id));
        setAlarms((prev) => withUnsaved(prev, waiting));
        setAlarmsFetchError(true);
      };
      // Authenticated — load from Supabase
      Promise.resolve(
        supabase
          .from("alarms")
          .select("*")
          .eq("user_id", userId)
          .order("created_at", { ascending: true })
      )
        .then(async ({ data, error }) => {
          if (!live) return;
          if (error) {
            console.warn("[BibleWake] Failed to load alarms from Supabase:", error);
            await failed();
            return;
          }
          // Alarms deleted earlier (offline, say) stay deleted, unless the phone still holds them.
          const { gone, held } = await finishDeletes(AsyncStorage, userId, { cancel: cancelForPlatform, drop: (id) => dropRow(id, userId) });
          if (!live) return;
          held.forEach((id) => markUndeleted(id, true));
          const kept = (data ?? []).filter((row) => !gone.has(row.id as string));
          // Every alarm verse is a seeded WEB passage (QA-05, D-008), whatever an older version saved.
          const joined = await saveUnsaved<Alarm>(AsyncStorage, userId, kept.map(rowToAlarm), { deleted: gone, save: (a) => saveRow(a, userId) });
          const changed = new Map(kept.map((row) => [row.id as string, Math.max(Date.parse(row.created_at ?? "") || 0, Date.parse(row.updated_at ?? "") || 0)]));
          const saved = joined.alarms.map((a) => ({ ...withWebVerse(a), changedAt: changed.get(a.id) ?? 0 }));
          // Signing out cancelled them on this phone, unsaved ones too: set them again, before the list says anything.
          const passed = await restoreAfterSignOut(AsyncStorage, userId, saved, rearm);
          if (passed.size) {
            void Promise.resolve(supabase.from("alarms").update({ enabled: false }).in("id", [...passed]).eq("user_id", userId)).catch(() => {});
          }
          if (!live) return;
          unsaved.current = joined.waiting;
          setAlarms(saved.map(({ changedAt: _changedAt, ...alarm }) => (passed.has(alarm.id) ? { ...alarm, enabled: false } : alarm)));
        })
        .catch((err) => {
          console.warn("[BibleWake] Failed to load alarms from Supabase (network):", err);
          return failed();
        })
        .finally(finish);

    } else {
      // Guest mode — AsyncStorage
      AsyncStorage.getItem(STORAGE_KEY)
        .then((data) => {
          if (data === null) {
            if (live) setAlarms([]);
            return;
          }
          const restored = (JSON.parse(data) as Alarm[]).map((a) =>
            withUsableId(Platform.OS, withWebVerse(normalizeAlarmChecks(a)), generateId));
          if (live) setAlarms(restored);
        })
        .catch(() => {
          if (live) setAlarmsFetchError(true);
        })
        .finally(finish);
    }
    return () => {
      live = false;
    };
  }, [userId, reloadNonce, markUndeleted]);

  const retryLoadAlarms = useCallback(() => {
    setReloadNonce((n) => n + 1);
  }, []);
  // Alarms made without an account arrive just after sign-in, often after the first read.
  useEffect(() => onAlarmsMoved(retryLoadAlarms), [retryLoadAlarms]);

  // ── Persist to AsyncStorage when in guest mode ───────────────────────────────
  useEffect(() => {
    if (loaded && !authLoading && !alarmsFetchError && loadedFor === userId && !userId) {
      AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(alarms)).catch(() => {});
    }
  }, [alarms, loaded, userId, loadedFor, authLoading, alarmsFetchError]);

  // Edits, switches and deletes of alarms the account doesn't have yet are kept with them.
  useEffect(() => {
    if (!userId || !loaded || authLoading || loadedFor !== userId || !unsaved.current.size) return;
    const waiting = alarms.filter((a) => unsaved.current.has(a.id));
    unsaved.current = new Set(waiting.map((a) => a.id));
    void writeUnsaved(AsyncStorage, userId, waiting);
  }, [alarms, loaded, userId, loadedFor, authLoading]);

  // Streaks and the week row are the server's (settlement is the only writer,
  // streak contract rule 1; QA-03): this context keeps no streak of its own.

  // ── Universal alarm cache (for both auth modes) ───────────────────────────
  // The background fetch task reads from ALARM_CACHE_KEY since authenticated
  // users don't have their alarms persisted to STORAGE_KEY.
  useEffect(() => {
    if (loaded && !authLoading && !alarmsFetchError && loadedFor === userId) {
      AsyncStorage.setItem(ALARM_CACHE_KEY, encodeRecoveryCache(userId, alarms)).catch(() => {});
    }
  }, [alarms, loaded, userId, loadedFor, authLoading, alarmsFetchError]);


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
    async (input: Omit<Alarm, "id">, registration?: { id: string; owner: string }): Promise<AddAlarmResult> => {
      const valid = () => generation === currentGeneration.current && (!registration || registration.owner === (userId ?? "local"));
      if (!valid()) return {success:false};
      const alarm = withWebVerse(input);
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

      if (!valid()) return {success:false};
      let newAlarm: Alarm;
      // One id for the phone and the account, so a save whose answer got lost can't leave two alarms.
      const id = registration?.id ?? generateId();

      if (userId) {
        // If this is a verse alarm, try to pick a random background image
        let verseBackgroundImageId = alarm.verseBackgroundImageId ?? null;
        if (alarm.alarmType === "verse" && alarm.verseRef && !verseBackgroundImageId) {
          verseBackgroundImageId = await pickRandomVerseBackground();
        }

        if (!valid()) return {success:false};
        const row = alarmToRow(
          { ...alarm, verseBackgroundImageId },
          userId
        );
        const { data, error } = await supabase
          .from("alarms")
          .insert({ ...row, id })
          .select()
          .single();

        if (!error && data) {
          newAlarm = rowToAlarm(data);
          const scheduled = valid() ? await scheduleOnPlatform(newAlarm) : {success:false, error:undefined};
          if (!valid() && scheduled.success) await cancelForPlatform(newAlarm.id).catch(() => {});
          if (!valid() || !scheduled.success) {
            await supabase.from("alarms").delete().eq("id", newAlarm.id).eq("user_id", userId);
            return { success: false, error: scheduled.error };
          }
          setAlarms((prev) => [...prev, newAlarm]);
          return { success: true, alarmId: newAlarm.id };
        }
      }

      // Guest mode or Supabase error — local only
      if (!valid() || (registration && userId)) return {success:false};
      newAlarm = { ...alarm, id };
      const scheduled = await scheduleOnPlatform(newAlarm);
      if (!scheduled.success) {
        return { success: false, error: scheduled.error };
      }
      if (!valid()) { await cancelForPlatform(newAlarm.id).catch(() => {}); return {success:false}; }
      if (userId) {
        // The account didn't take it, but it will ring: keep it listed and save it with the next load.
        unsaved.current = new Set([...unsaved.current, id]);
        await writeUnsaved(AsyncStorage, userId, [...(await readUnsaved(AsyncStorage, userId)).filter((a) => a.id !== id), newAlarm]);
        if (!valid()) return { success: true, alarmId: id };
      }
      setAlarms((prev) => [...prev, newAlarm]);
      return { success: true, alarmId: newAlarm.id };
    },
    [userId, generation, scheduleOnPlatform]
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

      if (currentGeneration.current !== generation) return { success: false };
      const existing = alarms.find((a) => a.id === id);
      if (!existing) return { success: false, error: "Alarm no longer exists." };
      const alarmToSchedule = normalizeAlarmChecks({ ...existing, ...updates });
      const scheduled = await scheduleOnPlatform(alarmToSchedule);
      if (!scheduled.success) return { success: false, error: scheduled.error };

      if (userId && !unsaved.current.has(id)) {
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
        Object.assign(patch, wakeUpCheckRowSettings(alarmToSchedule));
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
            if (currentGeneration.current === generation) await scheduleOnPlatform(existing);
            return { success: false, error: "Couldn't save your alarm changes. Check your connection and database migrations, then try again." };
          }
        }
      }

      if (currentGeneration.current !== generation) return { success: false };
      markUndeleted(id, false);
      setAlarms((prev) => prev.map((a) => (a.id === id ? alarmToSchedule : a)));
      return { success: true };
    },
    [alarms, userId, generation, scheduleOnPlatform, markUndeleted]
  );

  const deleteAlarm = useCallback(
    async (id: string): Promise<AddAlarmResult> => {
      if (currentGeneration.current !== generation) return { success: false };
      // Remembered first, so closing the app halfway can't bring the alarm back unnoticed.
      if (userId) await setDeleted(AsyncStorage, userId, id, true);
      try {
        await cancelForPlatform(id);
      } catch (error) {
        console.warn("[BibleWake] The phone did not cancel a deleted alarm:", error);
        if (userId) await setDeleted(AsyncStorage, userId, id, false);
        if (currentGeneration.current === generation) markUndeleted(id, true);
        return { success: false };
      }
      // The phone has let go. The account can catch up later.
      if (userId) {
        void dropRow(id, userId).then((dropped) => (dropped ? setDeleted(AsyncStorage, userId, id, false) : undefined));
      }
      if (currentGeneration.current === generation) {
        markUndeleted(id, false);
        setAlarms((prev) => prev.filter((a) => a.id !== id));
      }
      return { success: true };
    },
    [userId, generation, markUndeleted]
  );

  const toggleAlarm = useCallback(
    async (id: string): Promise<AddAlarmResult> => {
      if (currentGeneration.current !== generation) return { success: false };
      const existing = alarms.find((a) => a.id === id);
      if (!existing) return { success: false, error: "Alarm no longer exists." };
      const alarmToSchedule = { ...existing, enabled: !existing.enabled };
      const scheduled = await scheduleOnPlatform(alarmToSchedule);
      if (!scheduled.success) return { success: false, error: scheduled.error };
      if (currentGeneration.current !== generation) return { success: false };
      markUndeleted(id, false);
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
    [alarms, userId, generation, scheduleOnPlatform, markUndeleted]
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
        undeletedIds,
        toggleAlarm,
      markOneTimeAlarmConsumed,
        getNextAlarm,
        isLoaded: loaded && !authLoading && loadedFor === userId,
        alarmKitDenied,
        clearAlarmKitDenied: () => setAlarmKitDenied(false),
        alarmKitConfigureError,
        clearAlarmKitConfigureError: () => setAlarmKitConfigureError(false),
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
