/**
 * Which reviews are due today (BW-G2-08), from the progress the server's history rebuilds
 * (progressView.ts) and the scheduler's daily plan (scheduler.ts `planDay`): oldest due first,
 * then easier, then teaching order, capped at a daily dose. Pure, so the tests run it in Node.
 */
import type { ContentBundle } from "../contracts/content-schema.ts";
import type { PassagePath } from "../contracts/ids.ts";
import { planDay, type Assignment, type LocalDate, type PassageProgress } from "./scheduler.ts";

/** The device's local calendar date, `YYYY-MM-DD` (what settlement attributes the review to). */
export function localDateOf(date: Date): LocalDate {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** The unit's due reviews for `today`, in the order to do them. Only passages of this unit. */
export function dueReviews(
  progress: Iterable<PassageProgress>,
  bundle: ContentBundle,
  edition: string,
  today: LocalDate,
  maxReviews?: number,
): Assignment[] {
  const order = bundle.unit.passages.map((slug) => `${bundle.unit.path}/${slug}` as PassagePath);
  const inUnit = new Set<string>(order);
  const difficulty = Object.fromEntries(bundle.passages.map((p) => [p.path, p.difficulty]));
  return planDay({
    progress: [...progress].filter((p) => inUnit.has(p.passagePath)),
    passageOrder: order,
    edition,
    today,
    difficulty,
    maxReviews,
    maxNewLessons: 0,
  }).reviews;
}
