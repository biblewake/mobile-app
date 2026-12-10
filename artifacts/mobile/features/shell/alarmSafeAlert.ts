/**
 * `Alert.alert` that never covers a ringing alarm (QA-02 follow-up).
 *
 * A native alert is its own window, like a `Modal`: an async error that lands
 * while an alarm rings (a sign-in or billing callback, a failed schedule) would
 * sit over the ringing screen and its Stop. While the alarm flow is `ringing`
 * this drops the alert and returns false; at any other time it shows it and
 * returns true. The recital after Stop (`afterStop`) may still show its own
 * alerts, since that screen is the one asking.
 *
 * Use it instead of `Alert.alert` (lib/alarm/noModalOverAlarm.test.mjs checks).
 * Suppressed alerts are not replayed later: they answer a moment that has
 * passed, and a stale dialog after the alarm would only confuse.
 */
import { Alert, type AlertButton, type AlertOptions } from "react-native";

import { getAlarmSession } from "./alarmSession";

export function alarmSafeAlert(title: string, message?: string, buttons?: AlertButton[], options?: AlertOptions): boolean {
  if (getAlarmSession().flow === "ringing") {
    if (__DEV__) console.warn("[BibleWake] Alert suppressed while an alarm rings:", title);
    return false;
  }
  Alert.alert(title, message, buttons, options);
  return true;
}
