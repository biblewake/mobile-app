import { NativeModules, Platform } from "react-native";

/**
 * Requests the normal Android device credential flow before the alarm
 * challenge is shown. The native module is intentionally optional so iOS,
 * web, and Expo Go keep their existing behavior.
 */
export async function requestAndroidDeviceUnlock(): Promise<boolean> {
  if (Platform.OS !== "android") return true;
  const native = NativeModules.BibleWakeAlarm;
  const request = native?.unlock;
  if (typeof request !== "function") {
    // A production build must include the native wrapper. Fail closed rather
    // than revealing the challenge while the device is still locked.
    return false;
  }
  try {
    return (await request.call(native)) !== false;
  } catch {
    return false;
  }
}