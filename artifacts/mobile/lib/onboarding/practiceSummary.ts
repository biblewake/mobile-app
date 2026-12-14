import type { HomeState } from "../contracts/reward-settlement.ts";

type Snapshot = Pick<HomeState, "today"> & {
  streak: Pick<HomeState["streak"], "current" | "lastActiveLocalDate">;
};

/** The numbered pages are navigation, never evidence of a completion. */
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
    afterMilestone: !triedLesson && !triedConfession ? 18 : streak === null ? 17 : 16,
  };
}
