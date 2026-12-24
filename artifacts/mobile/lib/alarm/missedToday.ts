import { localDateOf } from "../learn/reviewQueue.ts";

/**
 * The latest Scripture alarm the server recorded as missed today, or null once today counts. Only
 * the outcome `missed`: an alarm the user stopped was answered, and is nobody's business to raise.
 */
export function missedToday(
  occurrences: readonly { scheduled_for: string; outcome: string }[],
  today: { localDate: string; dayCounts: boolean },
): Date | null {
  if (today.dayCounts) return null;
  const times = occurrences
    .filter((o) => o.outcome === "missed" && localDateOf(new Date(o.scheduled_for)) === today.localDate)
    .map((o) => Date.parse(o.scheduled_for));
  return times.length ? new Date(Math.max(...times)) : null;
}
