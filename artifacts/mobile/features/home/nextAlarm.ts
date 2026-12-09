/**
 * Display helpers for the legacy alarm record (`context/AlarmContext.tsx`),
 * which stores a 12-hour time with an `isPM` flag. Pure, no React Native.
 */
export interface LegacyAlarmTime {
  hour: number;
  minute: number;
  isPM: boolean;
}

/** The alarm's time as 0–23 hours. */
export function hour24({ hour, isPM }: Pick<LegacyAlarmTime, "hour" | "isPM">): number {
  const h = hour % 12;
  return isPM ? h + 12 : h;
}

/** The alarm's time in the user's language and clock format, e.g. "6:30 AM" or "06:30". */
export function formatAlarmTime(alarm: LegacyAlarmTime, locale: string): string {
  const date = new Date(2000, 0, 1, hour24(alarm), alarm.minute);
  try {
    return new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit" }).format(date);
  } catch {
    return new Intl.DateTimeFormat("en", { hour: "numeric", minute: "2-digit" }).format(date);
  }
}
