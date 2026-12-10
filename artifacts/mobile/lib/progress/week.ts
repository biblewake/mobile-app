/**
 * The streak week row (Sunday first, as the legacy week dots), built from the
 * server's Scripture-active days (`user_daily_activity.local_date`). Pure,
 * tested in week.test.mjs. QA-03: the week row reads the server, never a
 * local streak.
 */

/** `YYYY-MM-DD` for a local calendar date. */
export function localDateString(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** The current week's local dates, Sunday to Saturday. */
export function weekDates(today: Date): string[] {
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - today.getDay());
  return Array.from({ length: 7 }, (_, i) => localDateString(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)));
}

/** Day indices (0 = Sunday … 6 = Saturday) of this week that the server counts as Scripture-active. */
export function activeDayIndices(activeLocalDates: readonly string[], today: Date): number[] {
  const active = new Set(activeLocalDates);
  return weekDates(today)
    .map((date, i) => (active.has(date) ? i : -1))
    .filter((i) => i >= 0);
}

/** A success rate from the server, shown as a whole percent, never over 100 (honest numbers). */
export function successPercent(rate: number | null | undefined): number | null {
  if (rate === null || rate === undefined || !Number.isFinite(rate)) return null;
  return Math.round(Math.min(1, Math.max(0, rate)) * 100);
}
