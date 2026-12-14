import { normalizeWakeUpChecks, type WakeUpCheckType } from "../wakeUpChecks.ts";

export interface AlarmDraft {
  hour: number;
  minute: number;
  isPM: boolean;
  /** Sunday first, regardless of display order. */
  days: boolean[];
  verseMode?: "declare" | "memory";
  wakeUpCheckTypes?: WakeUpCheckType[];
  /** Native test accepted, never proof that sound was heard. */
  testAt?: number;
}

export const DEFAULT_ALARM: AlarmDraft = {
  hour: 6, minute: 30, isPM: false,
  days: [false, true, true, true, true, true, false],
  verseMode: "declare", wakeUpCheckTypes: [],
};

export function validAlarm(value: unknown): AlarmDraft | null {
  const a = value as Partial<AlarmDraft> | null;
  if (!a || !Number.isInteger(a.hour) || a.hour! < 1 || a.hour! > 12 ||
      !Number.isInteger(a.minute) || a.minute! < 0 || a.minute! > 59 ||
      typeof a.isPM !== "boolean" || !Array.isArray(a.days) ||
      a.days.length !== 7 || !a.days.every(d => typeof d === "boolean")) return null;
  return {
    hour: a.hour!, minute: a.minute!, isPM: a.isPM, days: [...a.days],
    verseMode: a.verseMode === "memory" ? "memory" : "declare",
    wakeUpCheckTypes: normalizeWakeUpChecks(a.wakeUpCheckTypes),
    ...(typeof a.testAt === "number" && Number.isFinite(a.testAt) ? { testAt: a.testAt } : {}),
  };
}

/** Only the finish step passes this selection to addAlarm. */
export function onboardingAlarmSettings(alarm: AlarmDraft) {
  const { hour, minute, isPM, days } = alarm;
  return {
    hour, minute, isPM, days: [...days],
    scheduleType: days.some(Boolean) ? "scheduled" as const : "one-time" as const,
    alarmType: "verse" as const,
    verseMode: alarm.verseMode ?? "declare",
    wakeUpCheckTypes: normalizeWakeUpChecks(alarm.wakeUpCheckTypes),
    wakeUpChecksConfigured: true,
  };
}

export function testAvailable(bridge: string) {
  return bridge === "android-contract" || bridge === "ios-alarmkit";
}

/** AlarmKit schedules five seconds ahead. Don't solicit a result while waiting. */
export function testPhase(at: number | undefined, now: number, bridge: string) {
  if (!testAvailable(bridge) || !at || now < at || now - at > 180_000) return "idle";
  if (now - at < (bridge === "ios-alarmkit" ? 9_000 : 3_000)) return "waiting";
  return "confirm";
}

export function dayOrder(firstWeekday = 1) {
  return Array.from({ length: 7 }, (_, i) => (firstWeekday - 1 + i) % 7);
}
