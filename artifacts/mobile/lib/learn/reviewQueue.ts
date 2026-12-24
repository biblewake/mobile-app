/**
 * Which reviews are due today (BW-G2-08), from the progress the server's history rebuilds
 * (progressView.ts) and the scheduler's daily plan (scheduler.ts `planDay`): oldest due first,
 * then easier, then teaching order, capped at a daily dose. Pure, so the tests run it in Node.
 */
import type { ContentBundle } from "../contracts/content-schema.ts";
import type { PassagePath } from "../contracts/ids.ts";
import { addDays, DEFAULT_MAX_REVIEWS, planDay, type Assignment, type LocalDate, type PassageProgress } from "./scheduler.ts";

/** The device's local calendar date, `YYYY-MM-DD` (what settlement attributes the review to). */
export function localDateOf(date: Date): LocalDate {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Due reviews for `today` across the units given, in the order to do them. */
export function dueReviews(
  progress: Iterable<PassageProgress>,
  bundles: readonly ContentBundle[],
  edition: string,
  today: LocalDate,
  maxReviews?: number,
): Assignment[] {
  const order = bundles.flatMap((b) => b.unit.passages.map((slug) => `${b.unit.path}/${slug}` as PassagePath));
  const known = new Set<string>(order);
  const difficulty = Object.fromEntries(bundles.flatMap((b) => b.passages.map((p) => [p.path, p.difficulty])));
  return planDay({
    progress: [...progress].filter((p) => known.has(p.passagePath)),
    passageOrder: order,
    edition,
    today,
    difficulty,
    maxReviews,
    maxNewLessons: 0,
  }).reviews;
}

/**
 * Five local calendar days from the current schedule. Each known due date appears once,
 * carrying excess forward at the same cap as the session. Do not predict future scores.
 */
export function reviewSchedule(progress: Iterable<PassageProgress>, bundles: readonly ContentBundle[], edition: string, today: LocalDate) {
  const entries = [...progress];
  const available = dueReviews(entries, bundles, edition, today, entries.length);
  const due = available.slice(0, DEFAULT_MAX_REVIEWS);
  const paths = new Set<string>(bundles.flatMap(b => b.passages.map(p => p.path)));
  const future = entries.filter(p => p.edition === edition && paths.has(p.passagePath) && p.dueOn && p.dueOn > today);
  let carry = 0;
  const forecast = Array.from({ length: 5 }, (_, offset) => {
    const day = addDays(today, offset);
    const scheduled = offset ? future.filter(p => p.dueOn === day).length : available.length;
    const count = Math.min(DEFAULT_MAX_REVIEWS, scheduled + carry);
    carry += scheduled - count;
    return { day, count };
  });
  const nextDay = future.map(p => p.dueOn as LocalDate).sort()[0] ?? null;
  const nextPaths = nextDay ? future.filter(p => p.dueOn === nextDay).slice(0, DEFAULT_MAX_REVIEWS).map(p => p.passagePath) : [];
  return { due, deferred: available.length - due.length, forecast, nextDay, nextPaths };
}
