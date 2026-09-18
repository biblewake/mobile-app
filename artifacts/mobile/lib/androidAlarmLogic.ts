export interface AlarmIdentity {
  id: string;
}

export function to24Hour(hour: number, isPM: boolean): number {
  return isPM ? (hour === 12 ? 12 : hour + 12) : hour === 12 ? 0 : hour;
}

export function nextWeeklyAlarmDate(
  hour24: number,
  minute: number,
  days: boolean[],
  now = new Date()
): Date {
  for (let daysAhead = 0; daysAhead <= 7; daysAhead++) {
    const candidate = new Date(now);
    candidate.setHours(hour24, minute, 0, 0);
    candidate.setDate(now.getDate() + daysAhead);
    if (days[candidate.getDay()] && candidate > now) return candidate;
  }
  throw new Error("At least one weekday must be selected.");
}

export function resolveAndroidSoundName(soundId?: string): string {
  if (!soundId) return "chirps.mp3";
  const separator = soundId.indexOf("_");
  const basename = separator >= 0 ? soundId.slice(separator + 1) : soundId;
  return `${basename}.mp3`;
}

export function findAlarmByRequestedId<T extends AlarmIdentity>(
  alarms: T[],
  requestedId?: string
): T | null {
  if (!requestedId) return null;
  return alarms.find((alarm) => alarm.id === requestedId) ?? null;
}

export function assertAndroidSchedulingCapabilities(input: {
  nativeSchedulerAvailable: boolean;
  exactAlarmCapable: boolean;
  notificationsGranted: boolean;
}): void {
  if (!input.nativeSchedulerAvailable) {
    throw new Error("Native Android alarm scheduler is unavailable");
  }
  if (!input.exactAlarmCapable) {
    throw new Error("Android exact alarm capability is unavailable");
  }
  if (!input.notificationsGranted) {
    throw new Error("Android notification permission is not granted.");
  }
}

export function claimCompletionOnce(ref: { current: boolean }): boolean {
  if (ref.current) return false;
  ref.current = true;
  return true;
}

export function consumeOneTimeAlarm<T extends AlarmIdentity & {
  scheduleType?: string;
  enabled: boolean;
}>(alarm: T): T {
  return alarm.scheduleType === "one-time"
    ? ({ ...alarm, enabled: false } as T)
    : alarm;
}

export function shouldConsumeOneTimeAlarm(input: {
  scheduleType?: string;
  isTest: boolean;
  isNativeOccurrence: boolean;
}): boolean {
  return input.scheduleType === "one-time" &&
    !input.isTest &&
    input.isNativeOccurrence;
}