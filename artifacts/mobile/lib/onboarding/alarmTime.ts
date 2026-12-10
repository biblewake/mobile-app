/**
 * The onboarding alarm's time steppers (BW-G2-07), on the alarm store's
 * 12-hour form (hour 1-12, minute 0-59, isPM). Pure; tested in
 * alarmTime.test.mjs.
 */
export interface AlarmTime {
  hour: number;
  minute: number;
  isPM: boolean;
}

const DAY = 24 * 60;

function toMinutes({ hour, minute, isPM }: AlarmTime): number {
  return ((hour % 12) + (isPM ? 12 : 0)) * 60 + minute;
}

function fromMinutes(total: number): AlarmTime {
  const m = ((total % DAY) + DAY) % DAY;
  const h24 = Math.floor(m / 60);
  return { hour: h24 % 12 === 0 ? 12 : h24 % 12, minute: m % 60, isPM: h24 >= 12 };
}

/** Moves the time by `minutes`, wrapping around midnight. */
export function shiftAlarmTime(time: AlarmTime, minutes: number): AlarmTime {
  return fromMinutes(toMinutes(time) + minutes);
}

/** "6:30 AM" style, for the onboarding card. Uses the device locale's digits. */
export function formatAlarmTime(time: AlarmTime, locale?: string): string {
  const { hour, minute, isPM } = time;
  const date = new Date(2000, 0, 1, (hour % 12) + (isPM ? 12 : 0), minute);
  return date.toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" });
}
