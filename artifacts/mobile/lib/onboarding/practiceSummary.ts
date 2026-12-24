import type { HomeState } from "../contracts/reward-settlement.ts";

type Snapshot = Pick<HomeState, "today"> & {
  streak: Pick<HomeState["streak"], "current" | "lastActiveLocalDate">;
};

/** The numbered pages are navigation, never evidence of a completion. */
/**
 * How the first lesson went. "recalled" needs the server's receipt and an unaided recall of 90% or
 * more; it is a good first recall, never mastery. Anything unconfirmed makes no claim.
 */
export function lessonResult(outcome: "pending" | "settled" | "rejected" | undefined, score: number | null, confirmedToday: boolean) {
  if (outcome === "rejected") return "failed";
  if (outcome === "settled") return score !== null && score >= 0.9 ? "recalled" : "practised";
  if (outcome === "pending") return "waiting";
  return confirmedToday ? "practised" : "waiting";
}

export function practiceSummary(skipped: readonly number[], home: Snapshot | null) {
  const triedLesson = !skipped.includes(10) && !skipped.includes(11);
  const triedConfession = !skipped.includes(13) && !skipped.includes(14);
  const lesson = triedLesson && home?.today.memorize === true;
  const confession = triedConfession && home?.today.confess === true;
  const active = lesson || confession;
  const streak = active && home && home.streak.lastActiveLocalDate === home.today.localDate && home.streak.current > 0
    ? home.streak.current : null;
  return {
    lesson,
    confession,
    active,
    streak,
    skippedBoth: !triedLesson && !triedConfession,
    unconfirmed: (triedLesson && !lesson) || (triedConfession && !confession),
    /** The first spark, once the server confirms the day; otherwise straight on to the alarm. */
    afterMilestone: streak === null ? 18 : 16,
  };
}
