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
 *  - Production Android alarm playback and its wake lock are owned by the
 *    native AlarmService. The JS audio player is used for alarm tests and iOS.
 */

import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";
import { t } from "i18next";
import { Platform } from "react-native";

import { Alarm } from "@/context/AlarmContext";
import { alarmBridgeKind, legacyAlarmToSpec, nativeAlarm } from "@/features/alarm";
import {
  canScheduleAndroidExactAlarms,
  cancelNativeAndroidAlarm,
  isNativeAndroidAlarmAvailable,
  scheduleNativeAndroidAlarm,
} from "@/lib/androidAlarmNative";
import {
  assertAndroidSchedulingCapabilities,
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
    name: t("alarm.notification.channel"),
    description: t("alarm.notification.channelDescription"),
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
 * Includes old follow-up IDs solely for cleanup after upgrading.
 */
export async function cancelAlarmNotifications(alarmId: string): Promise<void> {
  if (Platform.OS === "web") return;
  if (Platform.OS === "android") await cancelNativeAndroidAlarm(alarmId);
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
}

/** Cancel retired Expo notifications without touching any main alarm. */
export async function cancelRetiredFollowUpNotifications(): Promise<void> {
  if (Platform.OS === "web") return;
  const map = await loadNotifIds();
  const retiredKeys = Object.keys(map).filter((key) => key.endsWith(WAKEUP_SUFFIX));
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  const ids = new Set([
    ...retiredKeys.flatMap((key) => map[key] ?? []),
    ...scheduled.filter((item) => item.content.data?.type === "wakeup").map((item) => item.identifier),
  ]);
  await Promise.all([...ids].map((id) => Notifications.cancelScheduledNotificationAsync(id)));
  const presented = await Notifications.getPresentedNotificationsAsync();
  await Promise.all(presented
    .filter((item) => item.request.content.data?.type === "wakeup")
    .map((item) => Notifications.dismissNotificationAsync(item.request.identifier)));
  for (const key of retiredKeys) delete map[key];
  await saveNotifIds(map);
  await AsyncStorage.removeItem("@bible_wake_pending_wakeup_epochs_android");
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
    // Builds with the contract engine (BW-G2-02): native plans, rings,
    // snoozes, stops and reconciles; JS only hands it the definition.
    if ((await alarmBridgeKind()) === "android-contract") {
      const result = await nativeAlarm.schedule(legacyAlarmToSpec(alarm));
      if (result.status === "rejected") {
        throw new Error(`Android could not schedule this alarm (${result.reason}).`);
      }
      return;
    }
    // Builds from before the contract engine.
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
      }
    } catch (error) {
      await Promise.all(scheduled.map((id) => cancelNativeAndroidAlarm(id).catch(() => {})));
      throw error;
    }
    return;
  }

}

/** Pure 24-hour conversion shared by scheduling and deterministic tests. */
export { nextWeeklyAlarmDate, to24Hour } from "@/lib/androidAlarmLogic";
