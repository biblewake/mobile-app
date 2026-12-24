/** What Home can suggest from the learning plan: due reviews, the next lesson and mastered passages. */
import { useMemo } from "react";

import { orderedPassages, RELEASE_EDITION, useCurrentBundle } from "@/features/learn/content";
import { useLearnProgressLoaded, useLearnProgressView, useProgressSource } from "@/features/learn/progress";
import type { ContentBundle, Passage } from "@/lib/contracts/content-schema";
import { passageStatus, planDay } from "@/lib/learn/scheduler";

export interface HomePractice {
  bundle: ContentBundle;
  loaded: boolean;
  /** Reviews in the next session, or null when the history can't be read. */
  due: number | null;
  /** The next new passage, or null: at most one a day, none with eight or more reviews due. */
  lesson: Passage | null;
  /** Passages mastered so far, or null while unknown. */
  mastered: number | null;
}

export function useHomePractice(today: string): HomePractice {
  const bundle = useCurrentBundle();
  const view = useLearnProgressView();
  const loaded = useLearnProgressLoaded();
  const { known } = useProgressSource();
  return useMemo(() => {
    if (!known) return { bundle, loaded, due: null, lesson: null, mastered: null };
    const all = [...view.byPath.values()];
    const passages = orderedPassages(bundle);
    const paths = new Set<string>(passages.map((p) => p.path));
    // A lesson settled today, or finished offline and still waiting, is today's new passage.
    const learnedToday = all.some((p) => p.learnedOn === today) || [...view.finished].some((path) => !view.byPath.get(path)?.learnedOn);
    const plan = planDay({
      progress: all.filter((p) => paths.has(p.passagePath)),
      passageOrder: passages.map((p) => p.path),
      edition: RELEASE_EDITION,
      today,
      difficulty: Object.fromEntries(passages.map((p) => [p.path, p.difficulty])),
      maxNewLessons: learnedToday ? 0 : 1,
    });
    return {
      bundle,
      loaded,
      due: plan.reviews.length,
      lesson: passages.find((p) => p.path === plan.lesson?.passagePath) ?? null,
      mastered: all.filter((p) => ["memorized", "retained"].includes(passageStatus(p))).length,
    };
  }, [bundle, known, loaded, today, view]);
}
