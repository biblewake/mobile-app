/**
 * The permission requests onboarding makes, moved unchanged from the legacy
 * onboarding's PermissionScreen so alarms keep working (BW-G2-07):
 * - alarms: iOS asks AlarmKit (iOS 26+); Android alarms need the notification
 *   permission (Android 13+) for the full-screen alarm notification, and
 *   USE_EXACT_ALARM is granted at install.
 * - notifications: the "your dove is back" and reminder notifications.
 * Every request is best-effort and never throws: "Not now" always works.
 *
 * Each request sends `permission_result` with context `onboarding` (BW-G2-09)
 * and returns its result. A request that fails or can't be made is `not_asked`.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

import { track } from "@/features/analytics";
import { persistAlarmKitAuthStatus, requestAlarmKitPermission } from "@/lib/alarmKitScheduler";
import {
  alarmKitPermissionResult,
  notificationPermissionResult,
  type PermissionKind,
  type PermissionResult,
} from "@/lib/analytics/accountEvents";

function report(permission: PermissionKind, result: PermissionResult): PermissionResult {
  track("permission_result", { permission, result, context: "onboarding" });
  return result;
}

async function requestNotifications(): Promise<PermissionResult> {
  const response = await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowBadge: true, allowSound: true } });
  return notificationPermissionResult(response);
}

export async function requestAlarmPermission(): Promise<PermissionResult> {
  if (Platform.OS === "web") return "not_asked";
  // On Android the alarm's permission is the notifications one; on iOS it is AlarmKit.
  const permission: PermissionKind = Platform.OS === "android" ? "notifications" : "alarmkit";
  let result: PermissionResult = "not_asked";
  try {
    if (Platform.OS === "android") {
      result = await requestNotifications();
    } else {
      // Set the flag BEFORE requesting, so useAlarmPermission's foreground
      // listener knows it may check from now on (as the legacy step did).
      await AsyncStorage.setItem("@bible_wake_has_prompted_alarm", "true").catch(() => {});
      const status = await requestAlarmKitPermission();
      if (status !== "unavailable") await persistAlarmKitAuthStatus(status);
      result = alarmKitPermissionResult(status);
    }
  } catch {
    // best-effort
  }
  return report(permission, result);
}

export async function requestNotificationPermission(): Promise<PermissionResult> {
  if (Platform.OS === "web") return "not_asked";
  let result: PermissionResult = "not_asked";
  try {
    result = await requestNotifications();
  } catch {
    // best-effort
  }
  return report("notifications", result);
}
