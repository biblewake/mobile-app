/** What Home can suggest from the learning plan: due reviews, the next lesson and mastered passages, from every branch. */
import { useMemo } from "react";

import { RELEASE_EDITION, useBundles } from "@/features/learn/content";
import { useLearnProgressLoaded, useLearnProgressView, useProgressSource } from "@/features/learn/progress";
import { memorizePlan, type BranchPassage } from "@/lib/learn/branches";

export interface HomePractice {
  loaded: boolean;
  /** Reviews in the next session, or null when the history can't be read. */
  due: number | null;
  /** The next new passage and its unit, or null: at most one a day, and never before due reviews. */
  lesson: BranchPassage | null;
  /** Passages mastered so far, or null while unknown. */
  mastered: number | null;
}

/** The same plan as the Memorize tab, so the two never suggest different things. */
export function useHomePractice(today: string): HomePractice {
  const bundles = useBundles();
  const view = useLearnProgressView();
  const loaded = useLearnProgressLoaded();
  const { known } = useProgressSource();
  return useMemo(() => {
    if (!known) return { loaded, due: null, lesson: null, mastered: null };
    const { step, mastered } = memorizePlan({ bundles, view, edition: RELEASE_EDITION, today });
    return {
      loaded,
      due: step.kind === "review" || step.kind === "backlog" ? step.count : 0,
      lesson: step.kind === "learn" ? step.next : null,
      mastered,
    };
  }, [bundles, known, loaded, today, view]);
}
