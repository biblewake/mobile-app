/**
 * alarmScheduler — schedules and cancels local notifications for alarms.
 *
 * Each alarm can fire on multiple days of the week, so up to 7 weekly-repeating
 * notifications are created per alarm. One-time alarms (no days selected) get a
 * single DATE trigger for the next occurrence of that time.
 *
 * Notification IDs are persisted to AsyncStorage so they survive app restarts
 * and can be reliably cancelled.
 *
 * Android specifics:
 *  - A max-importance "alarm" channel is created once; max importance is required
 *    for USE_FULL_SCREEN_INTENT to work (lock-screen alarm overlay).
 *  - All notifications are posted to that channel so they bypass Doze mode and
 *    appear as full-screen intents on the lock screen.
 *  - WAKE_LOCK (declared in app.json) is required so the OS grants the CPU
 *    wakelock that expo-av acquires internally via staysActiveInBackground; see
 *    alarm-ringing.tsx where Audio.setAudioModeAsync actually activates this.
 */

import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

import { Alarm } from "@/context/AlarmContext";
import {
  canScheduleAndroidExactAlarms,
  cancelNativeAndroidAlarm,
  isNativeAndroidAlarmAvailable,
  scheduleNativeAndroidAlarm,
} from "@/lib/androidAlarmNative";
import {
  assertAndroidSchedulingCapabilities,
  nextWeeklyAlarmDate,
  resolveAndroidSoundName,
  to24Hour,
} from "@/lib/androidAlarmLogic";

// On iOS 26+, alarm scheduling is handled entirely by AlarmKit (alarmKitScheduler.ts).
// scheduleAlarmNotifications is a no-op on iOS so alarms are never double-fired.
// cancelAlarmNotifications remains active on iOS to clean up any legacy notifications.

const ANDROID_ALARM_CHANNEL_ID = "bible_wake_alarms";

/**
 * Create (or no-op if already exists) a high-importance Android notification
 * channel that enables full-screen intents and bypasses Doze.
 * Must be called before scheduling any notifications on Android.
 */
export async function ensureAndroidAlarmChannel(): Promise<void> {
  if (Platform.OS !== "android") return;
  await Notifications.setNotificationChannelAsync(ANDROID_ALARM_CHANNEL_ID, {
    name: "Alarms",
    description: "Bible Wake morning alarms",
    importance: Notifications.AndroidImportance.MAX,
    sound: "default",
    vibrationPattern: [0, 500, 200, 500],
    enableVibrate: true,
    showBadge: true,
    lockscreenVisibility:
      Notifications.AndroidNotificationVisibility.PUBLIC,
    bypassDnd: true,
  });
}

const NOTIF_IDS_KEY = "@bible_wake_notif_ids";

async function loadNotifIds(): Promise<Record<string, string[]>> {
  try {
    const raw = await AsyncStorage.getItem(NOTIF_IDS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

async function saveNotifIds(map: Record<string, string[]>): Promise<void> {
  try {
    await AsyncStorage.setItem(NOTIF_IDS_KEY, JSON.stringify(map));
  } catch {}
}

const WAKEUP_SUFFIX = "_wakeup";

/**
 * Cancel all scheduled notifications for a given alarm ID.
 * Always cancels both the main alarm's notifications and its wake-up-check
 * follow-up notifications (belt-and-suspenders — harmless if the latter
 * were never scheduled), so edit/delete/toggle-off never leaves a stale
 * follow-up notification behind.
 */
export async function cancelAlarmNotifications(alarmId: string): Promise<void> {
  if (Platform.OS === "web") return;
  const map = await loadNotifIds();
  const keys = [alarmId, `${alarmId}${WAKEUP_SUFFIX}`];
  const ids = keys.flatMap((k) => map[k] ?? []);
  await Promise.all(
    ids.map((id) =>
      Notifications.cancelScheduledNotificationAsync(id).catch(() => {})
    )
  );
  for (const k of keys) delete map[k];
  await saveNotifIds(map);
  await clearPendingWakeUpWindow(alarmId);
}

const PENDING_WAKEUP_KEY = "@bible_wake_pending_wakeup_epochs_android";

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
 * secondary wake-up-check notification (10 min later) is still pending.
 * Mirrors the iOS AlarmKit guard of the same name — used so a periodic
 * reschedule (background task) never clobbers a pending follow-up.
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

/**
 * Schedule (or reschedule) local notifications for an alarm.
 * Any previously scheduled notifications for this alarm are cancelled first.
 * Does nothing if the alarm is disabled.
 */
export async function scheduleAlarmNotifications(alarm: Alarm): Promise<void> {
  // iOS 26+: AlarmKit handles all alarm scheduling — do not double-fire via notifications.
  if (Platform.OS === "ios") return;
  if (Platform.OS === "web") return;
  // This is also called by reboot/background restoration, where there is no
  // preceding UI permission gate. Never claim an alarm was scheduled when
  // Android notifications are currently blocked.
  if (Platform.OS === "android") {
    const permission = await Notifications.getPermissionsAsync();
    assertAndroidSchedulingCapabilities({
      nativeSchedulerAvailable: isNativeAndroidAlarmAvailable,
      exactAlarmCapable: await canScheduleAndroidExactAlarms(),
      notificationsGranted: permission.status === "granted",
    });
    await cancelNativeAndroidAlarm(alarm.id);
    if (!alarm.enabled) return;
    const hour24 = to24Hour(alarm.hour, alarm.isPM);
    const soundName = resolveAndroidSoundName(alarm.soundId);
    const now = new Date();
    const dates: Array<{ date: Date; weekday: number }> = [];
    if (alarm.scheduleType === "one-time" || !alarm.days.some(Boolean)) {
      const date = new Date(now);
      date.setHours(hour24, alarm.minute, 0, 0);
      if (date <= now) date.setDate(date.getDate() + 1);
      dates.push({ date, weekday: -1 });
    } else {
      for (let day = 0; day < 7; day++) {
        if (!alarm.days[day]) continue;
        const date = new Date(now);
        date.setHours(hour24, alarm.minute, 0, 0);
        date.setDate(now.getDate() + ((day - now.getDay() + 7) % 7));
        if (date <= now) date.setDate(date.getDate() + 7);
        dates.push({ date, weekday: day + 1 });
      }
    }
    const scheduled: string[] = [];
    try {
      for (const { date, weekday } of dates) {
        const id = `${alarm.id}:${date.getTime()}`;
        await scheduleNativeAndroidAlarm({
          id,
          alarmId: alarm.id,
          at: date,
          type: "verse",
          soundName,
          vibrate: true,
          weekday,
          hour: hour24,
          minute: alarm.minute,
        });
        scheduled.push(id);
        if (alarm.wakeUpCheck) {
          const followUp = new Date(date.getTime() + 10 * 60 * 1000);
          const followUpId = `${id}:wakeup`;
          await scheduleNativeAndroidAlarm({
            id: followUpId,
            alarmId: alarm.id,
            at: followUp,
            type: "wakeup",
            soundName,
            vibrate: true,
            weekday: weekday > 0 ? followUp.getDay() + 1 : -1,
            hour: followUp.getHours(),
            minute: followUp.getMinutes(),
          });
          scheduled.push(followUpId);
        }
      }
    } catch (error) {
      await Promise.all(scheduled.map((id) => cancelNativeAndroidAlarm(id).catch(() => {})));
      throw error;
    }
    return;
  }

  await cancelAlarmNotifications(alarm.id);
  if (!alarm.enabled) return;

  const hour24 = alarm.isPM
    ? alarm.hour === 12
      ? 12
      : alarm.hour + 12
    : alarm.hour === 12
    ? 0
    : alarm.hour;

  // Ensure the Android alarm channel exists before scheduling.
  await ensureAndroidAlarmChannel();

  const baseContent = {
    title: "Bible Wake",
    // "default" plays the standard notification sound. "timeSensitive" interrupts
    // most Focus modes (Sleep, Work, etc.) without special Apple entitlements.
    sound: "default" as const,
    interruptionLevel: "timeSensitive" as const,
  };

  const mainContent: Notifications.NotificationContentInput = {
    ...baseContent,
    body: alarm.name || (alarm.verseRef ? `Time to recite: ${alarm.verseRef}` : "Time to wake up!"),
    // The main notification carries no "type" — alarm-ringing.tsx reads the
    // alarm's own challenge type (alarmType) from the alarm record itself.
    data: { alarmId: alarm.id },
  };

  const wakeupContent: Notifications.NotificationContentInput = {
    ...baseContent,
    body: "Wake-up check — confirm you're awake",
    // "type: wakeup" marks this as the follow-up event so alarm-ringing.tsx
    // always shows the typed-phrase challenge for it, regardless of the main
    // alarm's own alarmType.
    data: { alarmId: alarm.id, type: "wakeup" },
  };

  const scheduledIds: string[] = [];
  const wakeupScheduledIds: string[] = [];
  // Respect scheduleType: "one-time" always takes the one-off path regardless
  // of which day toggles were last active.
  const hasAnyDay = alarm.scheduleType !== "one-time" && alarm.days.some(Boolean);

  let mainEpochForWindow: number | null = null;

  if (!hasAnyDay) {
    // One-time: fire at the next occurrence of this time
    const now = new Date();
    const target = new Date();
    target.setHours(hour24, alarm.minute, 0, 0);
    if (target <= now) {
      target.setDate(target.getDate() + 1);
    }
    const id = await Notifications.scheduleNotificationAsync({
      content: mainContent,
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: target,
      },
    });
    scheduledIds.push(id);
    mainEpochForWindow = Math.floor(target.getTime() / 1000);

    if (alarm.wakeUpCheck) {
      const wakeupDate = new Date(target.getTime() + 10 * 60 * 1000);
      const wakeupId = await Notifications.scheduleNotificationAsync({
        content: wakeupContent,
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: wakeupDate,
        },
      });
      wakeupScheduledIds.push(wakeupId);
    }
  } else {
    // Weekly: one notification per enabled day
    // JS getDay() uses 0=Sunday…6=Saturday
    // expo-notifications weekday uses 1=Sunday…7=Saturday
    for (let dayIndex = 0; dayIndex < 7; dayIndex++) {
      if (!alarm.days[dayIndex]) continue;
      const weekday = dayIndex + 1;
      const id = await Notifications.scheduleNotificationAsync({
        content: mainContent,
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
          weekday,
          hour: hour24,
          minute: alarm.minute,
        },
      });
      scheduledIds.push(id);

      if (alarm.wakeUpCheck) {
        // Add 10 minutes, rolling hour/weekday over as needed so a late-night
        // alarm's follow-up still lands on the correct day.
        const totalMinutes = hour24 * 60 + alarm.minute + 10;
        const wakeupHour = Math.floor(totalMinutes / 60) % 24;
        const wakeupMinute = totalMinutes % 60;
        const dayShift = Math.floor(totalMinutes / (60 * 24));
        const wakeupWeekday = ((weekday - 1 + dayShift) % 7) + 1;
        const wakeupId = await Notifications.scheduleNotificationAsync({
          content: wakeupContent,
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
            weekday: wakeupWeekday,
            hour: wakeupHour,
            minute: wakeupMinute,
          },
        });
        wakeupScheduledIds.push(wakeupId);
      }
    }

    if (alarm.wakeUpCheck) {
      mainEpochForWindow = Math.floor(
        nextWeeklyOccurrence(hour24, alarm.minute, alarm.days).getTime() / 1000
      );
    }
  }

  const map = await loadNotifIds();
  map[alarm.id] = scheduledIds;
  if (wakeupScheduledIds.length > 0) {
    map[`${alarm.id}${WAKEUP_SUFFIX}`] = wakeupScheduledIds;
  } else {
    delete map[`${alarm.id}${WAKEUP_SUFFIX}`];
  }
  await saveNotifIds(map);

  if (alarm.wakeUpCheck && mainEpochForWindow !== null) {
    const pending = await loadPendingWakeups();
    pending[alarm.id] = mainEpochForWindow + 600;
    await savePendingWakeups(pending);
  } else {
    await clearPendingWakeUpWindow(alarm.id);
  }
}

/** Pure 24-hour conversion shared by scheduling and deterministic tests. */
export { nextWeeklyAlarmDate, to24Hour } from "@/lib/androidAlarmLogic";

/**
 * Finds the next concrete Date on which a weekly-repeating alarm would fire,
 * given a 24-hour time and the Bible Wake `days` array (index 0 = Sunday).
 * Used only to anchor the wake-up-check pending window, not for scheduling
 * itself (each day already gets its own WEEKLY trigger above).
 */
function nextWeeklyOccurrence(hour24: number, minute: number, days: boolean[]): Date {
  return nextWeeklyAlarmDate(hour24, minute, days);
}
