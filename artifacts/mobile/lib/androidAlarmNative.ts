import { NativeModules, Platform } from "react-native";

interface AndroidAlarmNativeModule {
  capability(): Promise<boolean>;
  fullScreenCapability(): Promise<boolean>;
  schedule(
    id: string,
    alarmId: string,
    at: number,
    type: "verse" | "wakeup",
    soundName: string,
    vibrate: boolean,
    weekday?: number,
    hour?: number,
    minute?: number,
  ): Promise<boolean>;
  cancel(id: string): Promise<boolean>;
  stop(): Promise<boolean>;
  unlock(): Promise<boolean>;
}

const native = NativeModules.BibleWakeAlarm as AndroidAlarmNativeModule | undefined;

export const isNativeAndroidAlarmAvailable =
  Platform.OS === "android" && !!native;

export async function canScheduleAndroidExactAlarms(): Promise<boolean> {
  if (Platform.OS === "android" && !native) return false;
  if (!isNativeAndroidAlarmAvailable) return true;
  return native!.capability();
}

export async function canUseAndroidFullScreenIntent(): Promise<boolean> {
  if (!isNativeAndroidAlarmAvailable) return true;
  return native!.fullScreenCapability();
}

export async function scheduleNativeAndroidAlarm(input: {
  id: string;
  alarmId: string;
  at: Date;
  type?: "verse" | "wakeup";
  soundName?: string;
  vibrate?: boolean;
  weekday?: number;
  hour?: number;
  minute?: number;
}): Promise<void> {
  if (!isNativeAndroidAlarmAvailable) {
    throw new Error("Native Android alarm scheduler is unavailable");
  }
  const ok = await native!.schedule(
    input.id,
    input.alarmId,
    input.at.getTime(),
    input.type ?? "verse",
    input.soundName ?? "",
    input.vibrate ?? true,
    input.weekday ?? -1,
    input.hour ?? input.at.getHours(),
    input.minute ?? input.at.getMinutes(),
  );
  if (!ok) throw new Error("Android alarm scheduler rejected the alarm");
}

export async function cancelNativeAndroidAlarm(id: string): Promise<void> {
  if (isNativeAndroidAlarmAvailable) await native!.cancel(id);
}

export async function stopNativeAndroidAlarm(): Promise<void> {
  if (isNativeAndroidAlarmAvailable) await native!.stop();
}

export async function requestAndroidUnlock(): Promise<boolean> {
  if (!isNativeAndroidAlarmAvailable) return true;
  return native!.unlock();
}