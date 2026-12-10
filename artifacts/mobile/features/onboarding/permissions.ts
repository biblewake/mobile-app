/**
 * The permission requests onboarding makes, moved unchanged from the legacy
 * onboarding's PermissionScreen so alarms keep working (BW-G2-07):
 * - alarms: iOS asks AlarmKit (iOS 26+); Android alarms need the notification
 *   permission (Android 13+) for the full-screen alarm notification, and
 *   USE_EXACT_ALARM is granted at install.
 * - notifications: the "your dove is back" and reminder notifications.
 * Every request is best-effort and never throws: "Not now" always works.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

import { persistAlarmKitAuthStatus, requestAlarmKitPermission } from "@/lib/alarmKitScheduler";

async function requestNotifications(): Promise<void> {
  await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowBadge: true, allowSound: true } });
}

export async function requestAlarmPermission(): Promise<void> {
  if (Platform.OS === "web") return;
  try {
    if (Platform.OS === "android") {
      await requestNotifications();
      return;
    }
    // Set the flag BEFORE requesting, so useAlarmPermission's foreground
    // listener knows it may check from now on (as the legacy step did).
    await AsyncStorage.setItem("@bible_wake_has_prompted_alarm", "true").catch(() => {});
    const status = await requestAlarmKitPermission();
    if (status !== "unavailable") await persistAlarmKitAuthStatus(status);
  } catch {
    // best-effort
  }
}

export async function requestNotificationPermission(): Promise<void> {
  if (Platform.OS === "web") return;
  try {
    await requestNotifications();
  } catch {
    // best-effort
  }
}
