// Converts an alarm from the current app (context/AlarmContext) into the
// contract's AlarmSpec (BW-G2-02), so the legacy screens schedule through the
// NativeAlarmModule until the G2 Alarms tab replaces them.
//
// The legacy verse is not copied: the offline cache holds only verse text
// seeded from engwebp (contract §5, D-008), so `passage` is null and the
// alarm rings and stops without a recital snapshot.
import type { AlarmSpec, IsoWeekday, LocalDate } from "../../lib/contracts/alarm.ts";
import { DEFAULT_SNOOZE_MAX_COUNT, DEFAULT_SNOOZE_MINUTES, DEFAULT_SOUND_ID } from "../../lib/contracts/alarm.ts";

/** The fields of context/AlarmContext's Alarm this needs. */
export interface LegacyAlarmLike {
  id: string;
  hour: number;
  minute: number;
  isPM: boolean;
  /** Index 0 = Sunday … 6 = Saturday. */
  days: boolean[];
  enabled: boolean;
  scheduleType?: "scheduled" | "one-time";
  soundId?: string;
}

function to24Hour(hour: number, isPM: boolean): number {
  return isPM ? (hour === 12 ? 12 : hour + 12) : hour === 12 ? 0 : hour;
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function localDate(d: Date): LocalDate {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * A legacy alarm as an AlarmSpec. One-time alarms (or alarms with no days)
 * ring at the next time the wall clock shows hour:minute, as before.
 * `now` is read in the device's zone, like the legacy scheduler.
 */
export function legacyAlarmToSpec(alarm: LegacyAlarmLike, now: Date = new Date()): AlarmSpec {
  const hour = to24Hour(alarm.hour, alarm.isPM);
  const localTime = `${pad(hour)}:${pad(alarm.minute)}`;
  const weekdays = alarm.days
    .map((on, jsDay) => (on ? ((jsDay === 0 ? 7 : jsDay) as IsoWeekday) : null))
    .filter((d): d is IsoWeekday => d !== null)
    .sort((a, b) => a - b);
  let schedule: AlarmSpec["schedule"];
  if (alarm.scheduleType === "one-time" || weekdays.length === 0) {
    const next = new Date(now);
    next.setHours(hour, alarm.minute, 0, 0);
    if (next <= now) next.setDate(next.getDate() + 1);
    schedule = { kind: "once", localDate: localDate(next), localTime };
  } else {
    schedule = { kind: "weekly", weekdays, localTime };
  }
  return {
    alarmId: alarm.id.toLowerCase() as AlarmSpec["alarmId"],
    schedule,
    timeZonePolicy: "device",
    enabled: alarm.enabled,
    soundId: alarm.soundId || DEFAULT_SOUND_ID,
    vibrate: true,
    snooze: { allowed: true, minutes: DEFAULT_SNOOZE_MINUTES, maxCount: DEFAULT_SNOOZE_MAX_COUNT },
    passage: null,
    challengeKey: null,
    ownerUserId: null,
  };
}
